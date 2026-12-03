# Browser tests for LLB pages. Uses a stand-in for Supabase, so no live data is touched.
# Run: pip install playwright && playwright install chromium && python3 tests/run.py
# (Set CHROME_PATH to use an already-installed Chromium.)
import os, json, threading, http.server, functools, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv.RequestHandlerClass = functools.partial(Quiet, directory=ROOT)
threading.Thread(target=srv.serve_forever, daemon=True).start()
B = 'http://127.0.0.1:8765/'
mock = open(os.path.join(ROOT, 'tests', 'mock-supabase.js')).read()
fails, errors = [], []

def check(name, cond):
    print(('PASS ' if cond else 'FAIL ') + name)
    if not cond: fails.append(name)

def seed(pg, tier, modules):
    pg.evaluate("""([tier, mods]) => {
      sessionStorage.setItem('mocksession', JSON.stringify({user:{id:'u1',email:'t@x.com'}}));
      sessionStorage.setItem('mockdb', JSON.stringify({tenants:[{id:'u1',tier}], modules_data: mods}));
    }""", [tier, modules])

def save(pg):
    pg.evaluate('window.__lastUpsert = null')
    pg.click('button[type=submit]')
    pg.wait_for_timeout(300)
    return pg.evaluate('window.__lastUpsert')

def visible(pg, key, nth=0):
    return pg.locator(f'[data-field="{key}"]').nth(nth).is_visible()

HOSTILE = 'Bob "Jr" <img src=x onerror=window.__pwned=1>'

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None)
    pg = br.new_page()
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(body=mock, content_type='application/javascript'))
    pg.route('https://cdn.tailwindcss.com/**', lambda r: r.fulfill(body='', content_type='application/javascript'))

    # ---- signed-out guard ----
    pg.goto(B + 'module.html?m=3.0'); pg.wait_for_url('**/index.html?signin=required'); pg.wait_for_timeout(300)
    check('signed-out user sent to sign-in with note', 'Please sign in' in pg.inner_text('#message'))

    # ---- registration: one path, account -> plan -> Module 1.0 ----
    pg.evaluate("sessionStorage.clear()")
    pg.goto(B + 'index.html'); pg.wait_for_selector('#login-form')
    pg.click('#tab-signup')
    check('sign-up shows the 3 steps', 'Choose plan' in pg.inner_text('#signup-form'))
    pg.fill('#su-first', 'Ruth Ann'); pg.fill('#su-last', 'Miller'); pg.fill('#su-city', 'Neosho'); pg.select_option('#su-state', 'MO')
    pg.fill('#su-email', 'ruthann@example.com'); pg.fill('#su-password', 'short')
    pg.click('#signup-form button[type=submit]'); pg.wait_for_timeout(300)
    check('sign-up blocked until password is 8+ characters and box ticked', 'index.html' in pg.url)
    pg.fill('#su-password', 'Testing123'); pg.check('#su-agree')
    pg.click('#signup-form button[type=submit]'); pg.wait_for_url('**/plans.html?welcome=1')
    su = pg.evaluate("JSON.parse(sessionStorage.getItem('__signup'))")
    check('sign-up sends name, city, state once', su['options']['data'] == {'first_name': 'Ruth Ann', 'last_name': 'Miller', 'city': 'Neosho', 'state': 'MO'})
    check('confirmation email link returns to plan step', su['options']['emailRedirectTo'].endswith('/plans.html?welcome=1'))
    pg.wait_for_selector('#plans button')
    check('new account lands on step 2 (choose plan)', pg.locator('#steps').is_visible() and 'Choose plan' in pg.inner_text('#steps'))
    # simulate Stripe confirming payment while the page waits
    pg.goto(B + 'plans.html?checkout=success'); pg.wait_for_timeout(500)
    pg.evaluate("Object.assign(window.__mockdb.tenants[0], {tier: 1, subscription_status: 'active', billing_interval: 'month', current_period_end: '2027-01-02T00:00:00Z', stripe_customer_id: 'cus_1'}); sessionStorage.setItem('mockdb', JSON.stringify(window.__mockdb))")
    pg.wait_for_selector('#start-module-1', timeout=8000)
    check('after payment: step 3 + "Start Module 1.0" shown', '✓ Choose plan' in pg.inner_text('#steps'))
    pg.wait_for_url('**/module.html?m=1.0&welcome=1', timeout=8000); pg.wait_for_selector('form')
    check('auto-continues to Module 1.0 with welcome note', 'Step 3 of 3' in pg.inner_text('#module-root'))
    check('Module 1.0 pre-filled from sign-up (no retyping)', pg.locator('[data-key=legal_name]').input_value() == 'Ruth Ann Miller'
          and pg.locator('section').nth(1).locator('[data-key=city]').input_value() == 'Neosho'
          and pg.locator('section').nth(1).locator('[data-key=state]').input_value() == 'MO')

    # ---- sign in routing ----
    pg.evaluate("sessionStorage.clear(); sessionStorage.setItem('mockdb', JSON.stringify({tenants:[{id:'u1',tier:0}], modules_data:[]}))")
    pg.goto(B + 'index.html'); pg.wait_for_selector('#login-form')
    pg.fill('#login-email', 'a@example.com'); pg.fill('#login-password', 'wrong-password'); pg.click('#login-form button[type=submit]'); pg.wait_for_timeout(300)
    check('wrong password: friendly message', 'don’t match' in pg.inner_text('#message'))
    pg.fill('#login-password', 'Testing123'); pg.click('#login-form button[type=submit]'); pg.wait_for_url('**/plans.html?welcome=1')
    check('sign-in with no plan goes straight to choose plan', True)
    pg.evaluate("sessionStorage.setItem('mockdb', JSON.stringify({tenants:[{id:'u1',tier:2,first_name:'Gloria',last_name:'Nguyen'}], modules_data:[]})); sessionStorage.removeItem('mocksession')")
    pg.goto(B + 'index.html'); pg.wait_for_selector('#login-form')
    pg.fill('#login-email', 'g@example.com'); pg.fill('#login-password', 'Testing123'); pg.click('#login-form button[type=submit]')
    pg.wait_for_selector('#module-list li')
    check('sign-in with a plan shows dashboard and name', 'Gloria Nguyen' in pg.inner_text('#auth-status'))

    # ---- dashboard with no plan (tier 0) ----
    seed(pg, 0, [])
    pg.goto(B + 'index.html'); pg.wait_for_selector('#module-list li')
    check('dashboard lists 8 modules', pg.locator('#module-list li').count() == 8)
    check('no plan: every module locked', pg.locator('#module-list li', has_text='🔒').count() == 8)
    check('no plan: "Choose a plan" banner shown', 'Choose a plan' in pg.inner_text('#plan-banner'))
    pg.goto(B + 'module.html?m=1.0'); pg.wait_for_timeout(400)
    check('no plan: module page asks to choose a plan', 'Choose a plan' in pg.inner_text('#module-root') and pg.locator('form').count() == 0)
    seed(pg, 1, [])
    pg.goto(B + 'index.html'); pg.wait_for_selector('#module-list li')
    check('Tier 1: Tier 2 modules locked', '🔒' in pg.inner_text('[data-module="5.0"]') and '🔒' in pg.inner_text('[data-module="7.0"]'))
    check('Tier 1: Military 6.0 open', '🔒' not in pg.inner_text('[data-module="6.0"]'))
    check('Tier 1: no plan banner', pg.inner_text('#plan-banner').strip() == '')

    # ---- Plans & Billing page ----
    pg.evaluate("sessionStorage.setItem('mockdb', JSON.stringify({tenants:[{id:'u1',tier:0,legacy_forever_credits:0}], modules_data:[]}))")
    pg.goto(B + 'plans.html'); pg.wait_for_selector('#plans button')
    check('plans: test-mode banner with test card', '4242 4242 4242 4242' in pg.inner_text('#test-banner'))
    check('plans: 4 "Choose Tier" buttons when no plan', pg.locator('#plans button', has_text='Choose Tier').count() == 4)
    check('plans: Legacy Forever locked without plan', 'Tier 2 and above' in pg.inner_text('#legacy-forever'))
    pg.click('#pick-year')
    check('plans: annual prices shown', '$199 / yr' in pg.inner_text('#plans') and 'Concierge & Legacy Delivery' in pg.inner_text('#plans'))
    pg.click('[data-tier="3"]'); pg.wait_for_url('**/index.html?stripe=billing-checkout')
    inv = pg.evaluate("JSON.parse(sessionStorage.getItem('__invoked'))")
    check('plans: Tier 3 annual sends correct checkout request', inv == {'fn': 'billing-checkout', 'body': {'kind': 'plan', 'tier': 3, 'interval': 'year'}})
    pg.evaluate("sessionStorage.setItem('mockdb', JSON.stringify({tenants:[{id:'u1',tier:2,subscription_status:'active',billing_interval:'month',current_period_end:'2027-01-02T00:00:00Z',stripe_customer_id:'cus_1',legacy_forever_credits:1}], modules_data:[]}))")
    pg.goto(B + 'plans.html'); pg.wait_for_selector('#plans')
    pg.wait_for_timeout(300)
    check('plans: current plan shown', 'Tier 2' in pg.inner_text('#current') and 'Renews' in pg.inner_text('#current'))
    check('plans: other tiers offer Upgrade/Switch, not checkout', pg.locator('#plans button', has_text='Choose Tier').count() == 0 and pg.locator('#plans button', has_text='Upgrade').count() == 2)
    check('plans: Tier 2 Legacy Forever price $19', '$19 per event' in pg.inner_text('#legacy-forever'))
    pg.select_option('#legacy-forever select', '3'); pg.click('#legacy-forever button'); pg.wait_for_url('**/index.html?stripe=billing-checkout')
    check('plans: Legacy Forever x3 request', pg.evaluate("JSON.parse(sessionStorage.getItem('__invoked'))") == {'fn': 'billing-checkout', 'body': {'kind': 'legacy_forever', 'quantity': 3}})
    pg.goto(B + 'plans.html'); pg.wait_for_selector('#current button')
    pg.click('#current button'); pg.wait_for_url('**/index.html?stripe=billing-portal')
    check('plans: Manage Billing opens portal', pg.evaluate("JSON.parse(sessionStorage.getItem('__invoked'))")['fn'] == 'billing-portal')

    # ---- Module 1.0: safe reload, old free-text relationship kept, row caps ----
    seed(pg, 1, [{'tenant_id': 'u1', 'module_number': 1.0, 'payload': {
        'legal_name': HOSTILE, 'residence': {'street': '1 Main', 'city': 'Joplin', 'state': 'MO', 'zip': '64801'},
        'family_members': [{'name': 'AJ', 'relationship': 'Son', 'state': 'KS'}, {'name': "O'Neil", 'relationship': 'Spouse'}],
        'professional_contacts': [], 'some_future_key': 'keep me'}}])
    pg.goto(B + 'module.html?m=1.0'); pg.wait_for_selector('form')
    check('quote+html name reloads exactly as text', pg.locator('[data-key=legal_name]').input_value() == HOSTILE)
    check('saved text never runs as code', pg.evaluate('window.__pwned') != 1)
    fam = pg.locator('[data-row=family_members]')
    check('old free-text relationship kept as "(previous answer)"', fam.nth(0).locator('[data-key=relationship]').input_value() == 'Son')
    check('new relationship dropdown value reloads', fam.nth(1).locator('[data-key=relationship]').input_value() == 'Spouse')
    check('family phone/alt/email fields present (BL-15)', all(fam.nth(0).locator(f'[data-key={k}]').count() == 1 for k in ('phone', 'alt_phone', 'email')))
    add = pg.locator('button:text("+ Add Family Member")')
    for _ in range(3): add.click()
    check('Tier 1 family cap: add disabled at 5 rows', fam.count() == 5 and add.is_disabled())
    fam.nth(4).locator('button:text("Remove")').click(); pg.wait_for_timeout(50)
    check('cap lifts after removing a row', not add.is_disabled())
    up = save(pg)
    check('module 1 saves as 1.0', up and up['module_number'] == 1.0)
    check('unknown saved keys preserved on save', up['payload'].get('some_future_key') == 'keep me')
    check('blank family rows dropped', len(up['payload']['family_members']) == 2)

    # ---- Module 2.1 still saves as 2.0 ----
    pg.goto(B + 'module.html?m=2.1'); pg.wait_for_selector('form')
    pg.locator('[data-key=desc]').fill('Tahoe'); pg.select_option('[data-key=category]', 'Vehicle')
    up = save(pg)
    check('module 2.1 saves as module_number 2.0', up['module_number'] == 2.0 and up['payload']['physical_assets'][0]['category'] == 'Vehicle')

    # ---- Module 4.0 conditional questions ----
    seed(pg, 1, [])
    pg.goto(B + 'module.html?m=4.0'); pg.wait_for_selector('form')
    check('resting-place questions hidden before a choice', not visible(pg, 'burial_resting_place') and not visible(pg, 'cremation_resting_place'))
    pg.select_option('[data-key=disposition_type]', 'Hydro Cremation')
    check('Hydro Cremation shows cremation placement (BL-21)', visible(pg, 'cremation_resting_place') and not visible(pg, 'burial_resting_place') and visible(pg, 'plot_details'))
    pg.select_option('[data-key=cremation_resting_place]', 'Columbarium Niche')
    pg.select_option('[data-key=disposition_type]', 'Traditional Burial')
    check('switching to burial swaps the question', visible(pg, 'burial_resting_place') and not visible(pg, 'cremation_resting_place'))
    pg.select_option('[data-key=burial_resting_place]', 'Mausoleum Crypt (Entombment)')
    pg.select_option('[data-key=organ_donation]', 'Yes — only the organs/tissues I list')
    check('organ "specific" shows list field (BL-22)', visible(pg, 'organs_specified') and visible(pg, 'donor_registry'))
    check('honors details hidden until Yes', not visible(pg, 'honors_elements'))
    pg.select_option('[data-key=military_honors_requested]', 'Yes')
    check('honors Yes shows branch + elements (BL-26)', visible(pg, 'honors_elements') and visible(pg, 'honors_branch'))
    pg.check('[data-field=honors_elements] input[value="Taps"]')
    pg.locator('[data-row=memorial_venues] [data-key=venue_name]').fill('First Church')
    check('Tier 1 venue cap: add disabled at 1 venue (BL-23)', pg.locator('button:text("+ Add Service / Venue")').is_disabled())
    up = save(pg); p4 = up['payload']
    check('hidden cremation answer NOT saved', 'cremation_resting_place' not in p4 and p4['burial_resting_place'] == 'Mausoleum Crypt (Entombment)')
    check('checkbox answers saved as a list', p4['honors_elements'] == ['Taps'])
    check('venues saved as a list', p4['memorial_venues'][0]['venue_name'] == 'First Church')

    # ---- Module 5.0 locked at Tier 1, open at Tier 2 ----
    pg.goto(B + 'module.html?m=5.0'); pg.wait_for_timeout(400)
    check('Module 5.0 locked at Tier 1', 'Tier 2' in pg.inner_text('#module-root') and pg.locator('form').count() == 0)
    seed(pg, 2, [])
    pg.goto(B + 'module.html?m=5.0'); pg.wait_for_selector('form')
    pg.select_option('[data-key=country]', 'United States')
    check('US story shows State question', visible(pg, 'state'))
    pg.locator('[data-key=title]').fill('The barn'); pg.locator('[data-key=story]').fill('We built it in 1998.')
    up = save(pg)
    check('Module 5.0 saves at Tier 2', up['module_number'] == 5.0 and up['payload']['legacy_entries'][0]['title'] == 'The barn')

    # ---- Module 6.0 branch-dynamic units + Tier 3 stories locked but preserved ----
    seed(pg, 1, [{'tenant_id': 'u1', 'module_number': 6.0, 'payload': {'military_stories': [{'title': 'Kosovo', 'story': 'kept'}]}}])
    pg.goto(B + 'module.html?m=6.0'); pg.wait_for_selector('form')
    pg.select_option('[data-key=branch]', 'Navy')
    check('Navy shows ship/unit, hides Army division (BL-25)', visible(pg, 'ship_or_unit') and not visible(pg, 'division'))
    pg.select_option('[data-key=branch]', 'Army')
    check('Army shows division, hides ship', visible(pg, 'division') and not visible(pg, 'ship_or_unit'))
    pg.locator('[data-row=duty_stations] [data-key=division]').fill('1st Infantry Division')
    check('Extended stories locked at Tier 1', 'Tier 3' in pg.inner_text('form') and pg.locator('[data-row=military_stories]').count() == 0)
    up = save(pg); p6 = up['payload']
    check('locked stories kept when saving at lower tier', p6['military_stories'] == [{'title': 'Kosovo', 'story': 'kept'}])
    check('duty station saved with Army echelon only', p6['duty_stations'][0]['division'] == '1st Infantry Division' and 'ship_or_unit' not in p6['duty_stations'][0])

    # ---- Module 7.0 required-in-row validation ----
    seed(pg, 2, [])
    pg.goto(B + 'module.html?m=7.0'); pg.wait_for_selector('form')
    up = save(pg)
    check('blank message rows do not block saving', up is not None and up['payload']['personal_messages'] == [])
    pg.locator('[data-row=personal_messages] [data-key=subject]').fill('For AJ')
    up = save(pg)
    check('half-filled message blocked until required answers given', up is None)
    row = pg.locator('[data-row=personal_messages]')
    row.locator('[data-key=recipient_name]').fill('AJ'); row.locator('[data-key=recipient_email]').fill('aj@example.com')
    row.locator('[data-key=message]').fill('Proud of you.'); row.locator('[data-key=delivery_day]').select_option('7')
    up = save(pg)
    check('complete message saves with delivery day', up and up['payload']['personal_messages'][0]['delivery_day'] == '7')

    # ---- old URLs / unknown module ----
    pg.goto(B + 'modules/module-3.html'); pg.wait_for_url('**/module.html?m=3.0'); pg.wait_for_selector('form')
    check('old module-3.html link still works', 'Legal & Fiduciary' in pg.inner_text('h2'))
    pg.goto(B + 'module.html?m=7.7'); pg.wait_for_timeout(300)
    check('unknown module shows message', 'not found' in pg.inner_text('#module-root'))
    br.close()

check('no browser errors', not errors)
if errors: print(errors[:5])
srv.shutdown()
print(f'\n{len(fails)} failed')
sys.exit(1 if fails else 0)
