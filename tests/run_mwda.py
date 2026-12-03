# Browser tests for the MWDA site and learning platform, with a stand-in for Supabase.
# Run: python3 tests/run_mwda.py   (CHROME_PATH can point at an installed Chromium)
import os, json, threading, http.server, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8766), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
B = 'http://127.0.0.1:8766/mwda/'
mock = open(os.path.join(ROOT, 'tests', 'mock-supabase-mwda.js')).read()
fails, errors = [], []

def check(name, cond):
    print(('PASS ' if cond else 'FAIL ') + name)
    if not cond: fails.append(name)

COURSES = [
    {'id': 'professional-end-of-life-doula-certification', 'title': 'Professional End-of-Life Doula Certification', 'summary': 'Core', 'sco_count': 31,
     'members_only': True, 'passing_score': 80, 'certificate_years': 2, 'is_certification': True, 'sort': 1, 'active': True},
    {'id': 'facilitating-legacy-work', 'title': 'Facilitating Legacy Work at the End of Life', 'summary': 'Legacy', 'sco_count': 15,
     'members_only': True, 'passing_score': 80, 'certificate_years': 2, 'is_certification': False, 'sort': 2, 'active': True},
]
DIRECTORY = [
    {'id': 'd1', 'first_name': 'Angela', 'last_name': 'Rivers', 'credentials': 'CEOLD', 'photo_url': None, 'city': 'Joplin', 'state': 'MO',
     'service_radius_miles': 40, 'offers_virtual': True, 'services': ['Vigil planning & sitting', 'Legacy projects'], 'languages': ['English'],
     'bio': '<img src=x onerror=window.__pwned=1> Former hospice nurse.', 'years_experience': 6, 'accepting_clients': True, 'plan': 'member',
     'mwda_certified': True, 'zip': '64801', 'outside_certifications': None, 'public_email': 'angela@example.com', 'public_phone': '417-555-0100',
     'website': 'javascript:alert(1)', 'certificates': []},
    {'id': 'd2', 'first_name': 'Beverly', 'last_name': 'Stone', 'credentials': None, 'photo_url': None, 'city': 'Tulsa', 'state': 'OK',
     'service_radius_miles': None, 'offers_virtual': False, 'services': [], 'languages': ['English'], 'bio': 'Chaplain.', 'years_experience': 12,
     'accepting_clients': False, 'plan': 'listing', 'mwda_certified': False, 'zip': None, 'outside_certifications': 'INELDA 2021',
     'public_email': None, 'public_phone': None, 'website': 'stone-doula.example.com', 'certificates': []},
]

def seed(pg, session=True, plan=None, extra=None):
    db = {'lms_courses': COURSES, 'directory': DIRECTORY, 'doula_profiles': [], 'doula_memberships': [], 'lms_sco_progress': [], 'lms_certificates': []}
    if plan:
        db['doula_memberships'] = [{'user_id': 'u1', 'plan': plan, 'status': 'active', 'current_period_end': '2099-01-01T00:00:00Z', 'cancel_at_period_end': False}]
        db['doula_profiles'] = [{'id': 'u1', 'first_name': 'Test', 'last_name': 'Doula', 'city': 'Joplin', 'state': 'MO', 'services': [], 'languages': ['English']}]
    db.update(extra or {})
    pg.goto(B + 'assets/mwda-seal.png')   # neutral same-origin page, so no app code rewrites the store
    pg.evaluate("""([s, db]) => { sessionStorage.clear();
      if (s) sessionStorage.setItem('mocksession', JSON.stringify({user:{id:'u1',email:'doula@example.com'}}));
      sessionStorage.setItem('mockdb', JSON.stringify(db)); }""", [session, db])

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None)
    pg = br.new_page(viewport={'width': 1280, 'height': 900})
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(body=mock, content_type='application/javascript'))
    pg.route('https://cdn.tailwindcss.com/**', lambda r: r.fulfill(body='window.tailwind={};', content_type='application/javascript'))
    pg.goto(B + 'index.html')

    # ---- Directory (public) ----
    seed(pg, session=False)
    pg.goto(B + 'index.html'); pg.wait_for_selector('#results a')
    check('directory lists published doulas', pg.locator('#results a').count() == 2)
    check('member and listed badges shown', 'MWDA Member' in pg.inner_text('#results') and 'Listed Doula' in pg.inner_text('#results'))
    check('certified badge shown', 'MWDA Certified' in pg.inner_text('#results'))
    check('bio shown as text, not code', pg.evaluate('window.__pwned') is None and '<img' in pg.inner_text('#results'))
    pg.select_option('#state', 'OK'); pg.click('#search-form button'); pg.wait_for_timeout(300)
    check('state filter narrows results', pg.locator('#results a').count() == 1 and 'Beverly' in pg.inner_text('#results'))
    check('two plan cards for doulas', pg.locator('#plan-cards > div').count() == 2 and '$199.99' in pg.inner_text('#plan-cards') and '$299.99' in pg.inner_text('#plan-cards'))
    check('signed-out header offers Sign In', 'Sign In' in pg.inner_text('#site-header'))

    # ---- Public profile ----
    pg.goto(B + 'doula.html?id=d1'); pg.wait_for_selector('article')
    txt = pg.inner_text('article')
    check('profile shows name and credentials', 'Angela Rivers, CEOLD' in txt)
    check('profile shows services and contact', 'Vigil planning' in txt and 'angela@example.com' in txt)
    check('unsafe website link not rendered', pg.locator('a[href^="javascript"]').count() == 0)
    pg.goto(B + 'doula.html?id=d2'); pg.wait_for_selector('article')
    check('plain website gets https link', pg.locator('a[href="https://stone-doula.example.com/"]').count() == 1)
    check('not-accepting status shown', 'Not accepting new clients' in pg.inner_text('article'))
    pg.goto(B + 'doula.html?id=nope'); pg.wait_for_timeout(400)
    check('missing profile handled', 'not available' in pg.inner_text('#profile'))

    # ---- Join: sign up -> choose plan -> checkout ----
    seed(pg, session=False)
    pg.goto(B + 'join.html?plan=member'); pg.wait_for_selector('#signup-form:not(.hidden)')
    check('test-mode banner on join page', 'Test mode' in pg.inner_text('#test-banner'))
    pg.fill('#su-first', 'Angela'); pg.fill('#su-last', 'Rivers'); pg.fill('#su-city', 'Joplin'); pg.select_option('#su-state', 'MO')
    pg.fill('#su-email', 'angela.rivers@example.com'); pg.fill('#su-password', 'short')
    pg.check('#su-agree'); pg.click('#signup-form button')
    check('short password refused', pg.locator('#plan-step.hidden').count() == 1)
    pg.fill('#su-password', 'testpass123'); pg.click('#signup-form button'); pg.wait_for_selector('#plan-step:not(.hidden)')
    meta = json.loads(pg.evaluate("sessionStorage.getItem('__signup')"))
    check('sign-up tagged as MWDA with profile fields', meta.get('app') == 'mwda' and meta.get('state') == 'MO' and meta.get('first_name') == 'Angela')
    check('chosen plan highlighted', pg.locator('#plan-cards .ring-2').count() == 1)
    check('3-step tracker on step 2', '✓ Create account' in pg.inner_text('#steps'))
    pg.click('#plan-cards button >> nth=0'); pg.wait_for_timeout(500)
    inv = json.loads(pg.evaluate("sessionStorage.getItem('__invoked')"))
    check('member checkout requested', inv == {'fn': 'mwda-billing', 'body': {'action': 'checkout', 'plan': 'member'}})

    # ---- Account: profile editor ----
    seed(pg, session=True, plan=None, extra={'doula_profiles': [{'id': 'u1', 'first_name': 'Angela', 'last_name': 'Rivers', 'city': 'Joplin', 'state': 'MO', 'services': [], 'languages': ['English']}]})
    pg.goto(B + 'account.html'); pg.wait_for_selector('#profile-form input[name=first_name]')
    pg.wait_for_timeout(300)
    check('no plan: account asks to choose a plan', 'Choose a plan' in pg.inner_text('#membership'))
    check('profile pre-filled from sign-up', pg.input_value('input[name=first_name]') == 'Angela' and pg.input_value('select[name=state]') == 'MO')
    pg.fill('input[name=credentials]', 'CEOLD'); pg.fill('textarea[name=bio]', 'I sit with families during vigils.')
    pg.check('input[value="Legacy projects"]'); pg.check('input[name=published]'); pg.fill('input[name=languages]', 'English, Spanish')
    pg.fill('input[name=website]', 'not a website')
    pg.click('#profile-form button'); pg.wait_for_timeout(300)
    check('bad website refused', 'Website should look like' in pg.inner_text('#profile-msg'))
    pg.fill('input[name=website]', 'https://angela.example.com'); pg.fill('input[name=service_radius_miles]', '40')
    pg.click('#profile-form button'); pg.wait_for_timeout(400)
    up = pg.evaluate('window.__lastUpsert')
    row = up and up['row']
    check('profile saved with services, languages, radius', row and row['services'] == ['Legacy projects'] and row['languages'] == ['English', 'Spanish'] and row['service_radius_miles'] == 40 and row['published'] is True)
    check('published without plan explains it is not live yet', 'once your plan is active' in pg.inner_text('#profile-msg'))
    pg.reload(); pg.wait_for_selector('#profile-form input[name=first_name]'); pg.wait_for_timeout(300)
    check('saved profile reloads', pg.input_value('textarea[name=bio]') == 'I sit with families during vigils.' and pg.is_checked('input[value="Legacy projects"]'))

    seed(pg, session=True, plan='member')
    pg.goto(B + 'account.html'); pg.wait_for_selector('#membership h2'); pg.wait_for_timeout(300)
    check('member: plan and renewal shown', 'MWDA Membership' in pg.inner_text('#membership') and 'Renews' in pg.inner_text('#membership'))
    check('member: training included', 'Included with your membership' in pg.inner_text('#training'))
    pg.click('#membership button'); pg.wait_for_timeout(400)
    inv = json.loads(pg.evaluate("sessionStorage.getItem('__invoked')"))
    check('manage billing opens portal', inv['body'] == {'action': 'portal'})
    seed(pg, session=True, plan='listing')
    pg.goto(B + 'account.html'); pg.wait_for_selector('#training h2'); pg.wait_for_timeout(300)
    check('listing only: training not included', 'does not include training' in pg.inner_text('#training'))

    seed(pg, session=False)
    pg.goto(B + 'account.html'); pg.wait_for_url('**/join.html?signin=1**')
    check('signed-out account page goes to sign in', 'signin=1' in pg.url)

    # ---- LMS catalog ----
    seed(pg, session=True, plan='listing')
    pg.goto(B + 'learn/index.html'); pg.wait_for_selector('#courses article')
    check('catalog lists 2 courses', pg.locator('#courses article').count() == 2)
    check('listing only: courses locked', pg.locator('#courses article', has_text='Included with MWDA Membership').count() == 2)
    seed(pg, session=True, plan='member')
    pg.goto(B + 'learn/index.html'); pg.wait_for_selector('#courses article')
    check('member: Start course buttons', pg.locator('#courses a', has_text='Start course').count() == 2)

    # ---- SCORM player ----
    seed(pg, session=True, plan='listing')
    pg.goto(B + 'learn/player.html?course=facilitating-legacy-work'); pg.wait_for_timeout(600)
    check('listing only: player blocked', 'included with MWDA Membership' in pg.inner_text('#gate') and pg.locator('#player.hidden').count() == 1)
    seed(pg, session=True, plan='member')
    pg.goto(B + 'learn/player.html?course=facilitating-legacy-work'); pg.wait_for_selector('#toc button')
    check('player lists 15 lessons', pg.locator('#toc button').count() == 15)
    pg.wait_for_timeout(2500)
    check('content found the SCORM API and initialized', pg.evaluate('window.API && window.API.state') == 'active')
    pg.click('#next'); pg.wait_for_timeout(2500)
    prog = pg.evaluate("window.__mockdb.lms_sco_progress")
    check('first lesson progress saved', len(prog) >= 1 and prog[0]['course_id'] == 'facilitating-legacy-work' and prog[0]['lesson_status'] in ('incomplete', 'completed', 'passed'))
    print('   lesson 1 status reported by content:', prog[0]['lesson_status'] if prog else None, '| time', prog[0].get('total_time') if prog else None)
    check('player moved to lesson 2', 'Module 1' in pg.inner_text('#lesson-name'))
    # Resume: reload returns to the last lesson
    pg.reload(); pg.wait_for_selector('#toc button'); pg.wait_for_timeout(800)
    check('reload resumes at last lesson', 'Module 1' in pg.inner_text('#lesson-name'))

    # Certificate flow: all lessons done -> certificate issued automatically
    idx = json.load(open(os.path.join(ROOT, 'mwda/learn/courses/facilitating-legacy-work/course.json')))
    done = [{'user_id': 'u1', 'course_id': 'facilitating-legacy-work', 'sco_id': i['id'], 'lesson_status': 'completed', 'score_raw': None} for i in idx['items'] if i['sco']]
    seed(pg, session=True, plan='member', extra={'lms_sco_progress': done})
    pg.goto(B + 'learn/player.html?course=facilitating-legacy-work'); pg.wait_for_url('**/certificate.html?code=TESTCODE01', timeout=8000)
    pg.wait_for_selector('article')
    check('certificate shows learner and course', 'Test Doula' in pg.inner_text('article') and 'Facilitating Legacy Work' in pg.inner_text('article'))
    check('certificate verified', 'Verified' in pg.inner_text('#out'))
    pg.goto(B + 'learn/certificate.html?code=BOGUS'); pg.wait_for_timeout(400)
    check('unknown certificate code reported', 'No certificate found' in pg.inner_text('#out'))

    br.close()

errs = [e for e in errors if 'favicon' not in e and 'Failed to load resource' not in e]
check('no JavaScript errors on any page', not errs)
for e in errs[:10]: print('   ', e)
print(f"\n{'ALL PASSED' if not fails else str(len(fails)) + ' FAILED'}")
srv.shutdown()
raise SystemExit(1 if fails else 0)
