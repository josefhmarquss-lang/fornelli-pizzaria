"""Teste de fumaça da interface em navegador real (Playwright/Chromium).
Uso:  node server/index.js (com DB temporário)  e depois  python3 tests/ui_smoke.py http://127.0.0.1:3199
Não faz parte do `npm test` (exige Playwright instalado)."""
import sys, re
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3199"
errors, results = [], []

def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS" if cond else "FAIL"), name, extra)

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_page(viewport={"width": 1200, "height": 900})
    page.on("console", lambda m: errors.append(m.text) if m.type in ("error",) else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE)

    # primeiro acesso: criar administrador
    page.wait_for_selector("form[data-form=setup]")
    check("tela de primeiro acesso aparece", True)
    page.fill("input[name=email]", "dono@example.com")
    page.fill("input[name=password]", "senha-bem-longa-123")
    page.click("button[type=submit]")
    page.wait_for_selector("nav.tabs")
    check("login após setup leva ao painel", page.locator("h2", has_text="Painel").count() == 1)
    check("modo teste sinalizado", page.locator("text=Modo de TESTE").count() >= 1)
    check("painel começa com zeros reais e aviso", page.locator("text=os zeros abaixo são reais").count() == 1)
    stats = page.locator(".stat .n").all_inner_texts()
    check("8 indicadores, todos 0", len(stats) == 8 and all(s == "0" for s in stats), str(stats))

    # cadastro
    page.click("nav button[data-view=restaurants]")
    page.click("button[data-act=new-restaurant]")
    page.fill("form[data-form=new-restaurant] input[name=name]", "Pizzaria <b>XSS</b> Teste")
    page.fill("form[data-form=new-restaurant] input[name=city]", "Maceió")
    page.select_option("form[data-form=new-restaurant] select[name=state]", "AL")
    page.select_option("form[data-form=new-restaurant] select[name=segment]", "pizzaria")
    page.fill("form[data-form=new-restaurant] input[name=phone]", "(82) 99999-1234")
    page.click("form[data-form=new-restaurant] button[type=submit]")
    page.wait_for_selector("tr.click")
    check("restaurante aparece na lista", page.locator("tr.click").count() == 1)
    check("HTML digitado é exibido como texto (sem XSS)", page.locator("tr.click b").count() == 0 and "<b>XSS</b>" in page.locator("tr.click").inner_text())

    # duplicado
    page.click("button[data-act=new-restaurant]")
    page.fill("form[data-form=new-restaurant] input[name=name]", "Pizzaria <b>XSS</b> Teste")
    page.fill("form[data-form=new-restaurant] input[name=city]", "Maceió")
    page.select_option("form[data-form=new-restaurant] select[name=state]", "AL")
    page.click("form[data-form=new-restaurant] button[type=submit]")
    page.wait_for_selector(".toast.err")
    check("duplicado é recusado com mensagem", "Duplicado" in page.locator(".toast.err").first.inner_text())
    page.keyboard.press("Escape")

    # detalhe → consentimento → mensagem
    page.click("tr.click")
    page.wait_for_selector(".modal")
    check("classificação mostrada como possível oportunidade", page.locator(".modal .badge", has_text="Possível oportunidade").count() >= 1)
    page.click("button[data-act=tab][data-tab=messages]")
    page.wait_for_selector("form[data-form=draft]")
    page.select_option("form[data-form=draft] select[name=template_id]", index=1)
    page.click("form[data-form=draft] button[type=submit]")
    page.wait_for_selector("button[data-act=approve]")
    check("aviso de falta de consentimento", page.locator("text=ainda não autorizou").count() == 1)
    page.click("button[data-act=approve]")
    page.wait_for_selector("button[data-act=send]")
    page.click("button[data-act=send]")
    page.wait_for_selector(".toast.err")
    check("envio sem consentimento é bloqueado", "Sem consentimento" in page.locator(".toast.err").last.inner_text())

    page.click("button[data-act=tab][data-tab=consent]")
    page.wait_for_selector("form[data-action=authorize]")
    page.fill("form[data-action=authorize] input[name=source]", "Respondeu SIM no WhatsApp")
    page.fill("form[data-action=authorize] textarea[name=evidence]", "Print arquivado em 08/10/2026")
    page.click("form[data-action=authorize] button[type=submit]")
    page.wait_for_selector(".modal .badge:has-text(\"Autorizou mensagens\")")
    check("consentimento registrado", page.locator(".modal .badge", has_text="Autorizou mensagens").count() >= 1)

    page.click("button[data-act=tab][data-tab=messages]")
    page.wait_for_selector("button[data-act=send]")
    page.click("button[data-act=send]")
    page.wait_for_selector(".toast:has-text(\"TESTE registrado\")")
    page.wait_for_selector(".modal .badge:has-text(\"TESTE\")")
    check("envio de teste registrado e marcado como TESTE", page.locator(".modal .badge", has_text="TESTE").count() >= 1)

    # simular PARAR e checar supressão
    page.click("button[data-act=close]")
    page.click("nav button[data-view=conversations]")
    page.wait_for_selector("form[data-form=simulate]")
    page.fill("form[data-form=simulate] input[name=phone]", "82999991234")
    page.fill("form[data-form=simulate] input[name=text]", "PARAR")
    page.click("form[data-form=simulate] button[type=submit]")
    page.wait_for_selector("h2:has-text(\"Conversas\")")
    page.wait_for_timeout(600)
    page.click("nav button[data-view=settings]")
    page.wait_for_selector("h3:has-text(\"Lista de supressão\")")
    check("número aparece na lista de supressão", page.locator("td", has_text="+5582999991234").count() == 1)

    # painel com números reais
    page.click("nav button[data-view=dashboard]")
    page.wait_for_selector(".stat")
    stats = page.locator(".stat .n").all_inner_texts()
    check("painel: 1 restaurante, 0 enviadas reais, 0 autorizados (após PARAR)", stats[0] == "1" and stats[4] == "0" and stats[3] == "0", str(stats))

    # visões restantes carregam sem erro
    for v in ["discovery", "templates", "settings"]:
        page.click(f"nav button[data-view={v}]")
        page.wait_for_selector("main h2")
    page.screenshot(path="/tmp/ui_desktop_settings.png", full_page=True)

    # celular
    m = b.new_page(viewport={"width": 390, "height": 800})
    m.on("pageerror", lambda e: errors.append(str(e)))
    m.goto(BASE)
    m.fill("input[name=email]", "dono@example.com")
    m.fill("input[name=password]", "senha-bem-longa-123")
    m.click("button[type=submit]")
    m.wait_for_selector("nav.tabs")
    overflow = m.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
    check("sem rolagem horizontal no celular (painel)", not overflow)
    m.click("nav button[data-view=restaurants]")
    m.wait_for_selector("tr.click")
    overflow = m.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
    check("sem rolagem horizontal no celular (lista)", not overflow)
    m.screenshot(path="/tmp/ui_mobile_list.png", full_page=True)
    b.close()

csp = [e for e in errors if "Content Security Policy" in e or "Refused" in e]
check("nenhuma violação de CSP", not csp, str(csp))
js_errors = [e for e in errors if "Failed to load resource" not in e]  # 401/409/422 acima são respostas esperadas da API
check("nenhum erro de JavaScript no console", not js_errors, str(js_errors))
failed = [n for n, ok in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} verificações da interface passaram")
sys.exit(1 if failed else 0)
