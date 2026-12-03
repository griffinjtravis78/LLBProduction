# Browser tests for LLB pages. Uses a stand-in for Supabase, so no live data is touched.
# Run: pip install playwright && playwright install chromium && python3 tests/run.py
import json, threading, http.server, functools, sys
from playwright.sync_api import sync_playwright
import os; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8765),functools.partial(http.server.SimpleHTTPRequestHandler,directory=ROOT))
threading.Thread(target=srv.serve_forever,daemon=True).start()
B='http://127.0.0.1:8765/'
mock=open(os.path.join(ROOT,'tests','mock-supabase.js')).read()
fails=[]; errors=[]
def check(name, cond):
    print(('PASS ' if cond else 'FAIL ')+name); 
    if not cond: fails.append(name)
with sync_playwright() as p:
    br=p.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None)
    pg=br.new_page()
    pg.on('console', lambda m: m.type=='error' and errors.append(m.text))
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(body=mock, content_type='application/javascript'))
    pg.route('https://cdn.tailwindcss.com/**', lambda r: r.fulfill(body='', content_type='application/javascript'))
    # 1 signed-out guard
    pg.goto(B+'module.html?m=3.0'); pg.wait_for_url('**/index.html?signin=required'); pg.wait_for_timeout(300)
    check('signed-out user sent to sign-in with note', 'Please sign in' in pg.inner_text('#message'))
    # seed: signed in + migrated Module 1 data with hostile text
    pg.evaluate("""()=>{sessionStorage.setItem('mocksession',JSON.stringify({user:{id:'u1',email:'t@x.com'}}));
      sessionStorage.setItem('mockdb',JSON.stringify({tenants:[{id:'u1',tier:0}],modules_data:[
       {tenant_id:'u1',module_number:1.0,payload:{legal_name:'Bob "Jr" <img src=x onerror=window.__pwned=1>',residence:{street:'1 Main',city:'Joplin',state:'MO',zip:'64801'},estate_objectives:'keep farm',
        family_members:[{name:'AJ',relationship:'Son',state:'KS'},{name:"O'Neil",relationship:'Spouse'}],professional_contacts:[]}},
       {tenant_id:'u1',module_number:4.0,payload:{disposition_type:'Cremation',venue_city:'Neosho',venue_state:'MO',venue_zip:'64850'}}]}))}""")
    pg.goto(B+'index.html'); pg.wait_for_timeout(500)
    check('dashboard lists 5 modules', pg.locator('#module-list li').count()==5)
    # 2 module 1 reload + safety
    pg.goto(B+'module.html?m=1.0'); pg.wait_for_selector('form')
    check('quote+html name reloads exactly as text', pg.locator('[data-key=legal_name]').input_value()=='Bob "Jr" <img src=x onerror=window.__pwned=1>')
    check('saved text never runs as code', pg.evaluate('window.__pwned')!=1)
    check('residence state reloads', pg.locator('section').nth(1).locator('[data-key=state]').input_value()=='MO')
    fam=pg.locator('[data-row=family_members]')
    check('2 family rows reload', fam.count()==2)
    check('family row state reloads', fam.nth(0).locator('[data-key=state]').input_value()=='KS')
    check("apostrophe name reloads", fam.nth(1).locator('[data-key=name]').input_value()=="O'Neil")
    pg.click('text=+ Add Family Member'); check('add row', fam.count()==3)
    check('rows renumbered', fam.nth(2).locator('h4').inner_text()=='Family Member 3')
    fam.nth(2).locator('button:text("Remove")').click(); check('remove row', fam.count()==2)
    pg.locator('[data-row=professional_contacts]').nth(0).locator('[data-key=name]').fill('Smith Law')
    pg.click('button[type=submit]'); pg.wait_for_function('window.__lastUpsert')
    up=pg.evaluate('window.__lastUpsert')
    check('module 1 saves as 1.0', up['module_number']==1.0)
    keys=set(up['payload'])
    check('module 1 payload keys match original', keys=={'legal_name','residence','family_members','professional_contacts','estate_objectives','updated_at'})
    check('residence nested object', set(up['payload']['residence'])=={'street','city','state','zip'})
    check('blank professional rows dropped, filled kept', len(up['payload']['professional_contacts'])==1 and up['payload']['professional_contacts'][0]['name']=='Smith Law')
    check('save message', 'saved' in pg.inner_text('[role=status]'))
    check('nav next goes to 2.1', pg.locator('nav a').nth(1).get_attribute('href')=='module.html?m=2.1')
    # 3 module 2.1 number
    pg.goto(B+'module.html?m=2.1'); pg.wait_for_selector('form')
    pg.locator('[data-key=desc]').fill('Tahoe'); pg.select_option('[data-key=category]','Vehicle')
    pg.evaluate('window.__lastUpsert=null'); pg.click('button[type=submit]'); pg.wait_for_function('window.__lastUpsert')
    up=pg.evaluate('window.__lastUpsert')
    check('module 2.1 saves as module_number 2.0', up['module_number']==2.0 and up['payload']['physical_assets'][0]['category']=='Vehicle')
    # 4 module 4 reload
    pg.goto(B+'module.html?m=4.0'); pg.wait_for_selector('form')
    check('module 4 venue city/state/zip reload', [pg.locator(f'[data-key={k}]').input_value() for k in ('venue_city','venue_state','venue_zip')]==['Neosho','MO','64850'])
    check('module 4 last nav goes to dashboard', pg.locator('nav a').nth(1).get_attribute('href')=='index.html')
    # 5 module 2.2 notice + required validation on module 4
    pg.goto(B+'module.html?m=2.2'); pg.wait_for_selector('form')
    check('2.2 security notice shown', 'never enter full account numbers' in pg.inner_text('#module-root'))
    # 6 old url
    pg.goto(B+'modules/module-3.html'); pg.wait_for_url('**/module.html?m=3.0'); pg.wait_for_selector('form')
    check('old module-3.html link still works', 'Legal & Fiduciary' in pg.inner_text('h2'))
    pg.goto(B+'module.html?m=7.7'); pg.wait_for_timeout(300)
    check('unknown module shows message', 'not found' in pg.inner_text('#module-root'))
    br.close()
check('no browser errors', not errors); print(errors[:5])
srv.shutdown(); sys.exit(1 if fails else 0)
