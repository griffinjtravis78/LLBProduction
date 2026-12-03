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
    pg.fill('#su-password', 'testpass123'); pg.click('#signup-form button'); pg.wait_for_selector('#screen-step:not(.hidden)')
    meta = json.loads(pg.evaluate("sessionStorage.getItem('__signup')"))
    check('sign-up tagged as MWDA with profile fields', meta.get('app') == 'mwda' and meta.get('state') == 'MO' and meta.get('first_name') == 'Angela')
    check('screening comes before plans', pg.locator('#plan-step.hidden').count() == 1 and pg.locator('#questions fieldset').count() == 13)
    check('4-step tracker on screening step', '✓ Create account' in pg.inner_text('#steps') and 'Screening questions' in pg.inner_text('#steps'))
    pg.wait_for_function("document.querySelector('#terms-doc').textContent.includes('Refund')")
    check('refund policy shown on screening step', 'no part of your fees will be refunded' in pg.eval_on_selector('#terms-doc', 'e => e.textContent'))
    GOOD = {'age_18': 'yes', 'has_gov_id': 'yes', 'agrees_background': 'yes', 'agrees_monitoring': 'yes', 'can_get_insurance': 'yes', 'agrees_nonmedical': 'yes',
            'conviction_7yr': 'no', 'pending_charge': 'no', 'registry_listing': 'no', 'abuse_finding': 'no', 'license_discipline': 'no', 'prior_removal': 'no', 'truthful': 'yes'}
    def answer(ans):
        for k, v in ans.items(): pg.check(f'input[name="{k}"][value="{v}"]')
    answer({**GOOD, 'conviction_7yr': 'yes'})
    pg.check('#refund-ok'); pg.fill('#screen-sign', 'Angela Rivers'); pg.click('#screen-form button'); pg.wait_for_timeout(400)
    check('disqualifying answer: no plans offered', pg.locator('#not-eligible:not(.hidden)').count() == 1 and pg.locator('#plan-step.hidden').count() == 1)
    pg.click('#redo-screen'); pg.wait_for_selector('#screen-step:not(.hidden)')
    check('previous answers pre-filled when reviewing', pg.is_checked('input[name="conviction_7yr"][value="yes"]'))
    answer(GOOD); pg.fill('#screen-sign', 'Angela Rivers'); pg.click('#screen-form button'); pg.wait_for_selector('#plan-step:not(.hidden)')
    sc = pg.evaluate('window.__rpc')
    check('screening saved with signature and refund acceptance', sc[0] == 'submit_doula_screening' and sc[1]['p_refund_terms'] is True and sc[1]['p_signed_name'] == 'Angela Rivers' and len(sc[1]['p_answers']) == 13)
    check('chosen plan highlighted', pg.locator('#plan-cards .ring-2').count() == 1)
    check('tracker on choose-plan step', '✓ Screening questions' in pg.inner_text('#steps'))
    pg.click('#plan-cards button >> nth=0'); pg.wait_for_timeout(500)
    inv = json.loads(pg.evaluate("sessionStorage.getItem('__invoked')"))
    check('member checkout requested', inv == {'fn': 'mwda-billing', 'body': {'action': 'checkout', 'plan': 'member'}})
    pg.goto(B + 'join.html'); pg.wait_for_selector('#plan-step:not(.hidden)')
    check('returning eligible applicant goes straight to plans', True)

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

    # ---- Onboarding checklist ----
    DOCS = [{'key': k, 'title': t, 'version': '2026-12-03', 'sort': i} for i, (k, t) in enumerate([
        ('membership_terms', 'Membership Terms and Refund Policy'), ('program_disclosure', 'Program Disclosure'), ('background_disclosure', 'Background Check Disclosure'),
        ('background_authorization', 'Background Check Authorization'), ('doula_agreement', 'Doula Agreement'), ('listing_consent', 'Listing Consent'), ('privacy_notice', 'Privacy Notice')])]
    STATUS = {'cert_status': 'applicant', 'certified': False, 'checklist': {'membership': True, 'agreements': False, 'contact': False, 'identity': False, 'background': False,
              'training': False, 'insurance': False, 'training_detail': [
                  {'course': 'professional-end-of-life-doula-certification', 'title': 'Professional End-of-Life Doula Certification', 'available': True, 'done': True},
                  {'course': 'llb-software-for-doulas', 'title': 'Using LLB with Families', 'available': False, 'done': False}]}}
    seed(pg, session=True, plan='member', extra={'mwda_documents': DOCS, 'cert_status': STATUS,
         'doula_agreements': [{'user_id': 'u1', 'doc_key': 'membership_terms', 'doc_version': '2026-12-03', 'signed_name': 'Test Doula', 'signed_at': '2026-12-03T10:00:00Z'}]})
    pg.goto(B + 'onboarding.html'); pg.wait_for_selector('#docs details')
    check('checklist shows 7 requirements', '1 of 7 requirements complete' in pg.inner_text('#overview'))
    check('membership terms already signed at screening', 'Signed by Test Doula' in pg.eval_on_selector('#docs', 'e => e.textContent'))
    check('LLB course shown as coming soon', 'Coming soon' in pg.inner_text('#sec-training'))
    pg.wait_for_timeout(300)
    check('first unsigned document opened and loaded', 'Program Disclosure' in pg.inner_text('#docs') and 'DRAFT' in pg.inner_text('#docs details[open]'))
    for title in ['Background Check Disclosure', 'Background Check Authorization']:
        d = pg.locator('#docs details').filter(has=pg.locator('summary', has_text=title))
        if not d.evaluate('e => e.open'): d.locator('summary').click()
        d.locator('input[type=checkbox]').check(); d.locator('input[placeholder="Type your full legal name"]').fill('Angela Marie Rivers'); d.locator('button', has_text='Sign').click()
        pg.wait_for_timeout(400)
    ins = pg.evaluate('window.__mockdb.doula_agreements')
    check('documents signed with version and typed name', any(a['doc_key'] == 'background_authorization' and a['doc_version'] == '2026-12-03' and a['signed_name'] == 'Angela Marie Rivers' for a in ins))
    check('both background documents trigger consent', pg.evaluate("(window.__mockdb.doula_onboarding.find(x => x.user_id === 'u1') || {}).bg_status") == 'consented')
    pg.fill('#contact-form [name=legal_first]', 'Angela'); pg.fill('#contact-form [name=legal_last]', 'Rivers')
    pg.fill('#contact-form [name=home_street]', '100 Main St'); pg.fill('#contact-form [name=home_city]', 'Joplin'); pg.select_option('#contact-form [name=home_state]', 'MO')
    pg.fill('#contact-form [name=home_zip]', '64801'); pg.fill('#contact-form [name=personal_phone]', '417-555-0101'); pg.fill('#contact-form [name=hourly_rate]', '55')
    check('public email defaults to account email', pg.input_value('#contact-form [name=public_email]') == 'doula@example.com')
    pg.click('#contact-form button'); pg.wait_for_timeout(500)
    o = pg.evaluate("window.__mockdb.doula_onboarding.find(x => x.user_id === 'u1')")
    prof = pg.evaluate("window.__mockdb.doula_profiles.find(x => x.id === 'u1')")
    check('private contact saved to onboarding record', o and o['home_city'] == 'Joplin' and o['personal_phone'] == '417-555-0101')
    check('hourly rate and public email saved to profile', prof['hourly_rate'] == 55 and prof['public_email'] == 'doula@example.com')
    pg.click('#sec-identity button'); pg.wait_for_timeout(400)
    check('ID verification starts Stripe Identity', json.loads(pg.evaluate("sessionStorage.getItem('__invoked')"))['fn'] == 'mwda-identity')
    pg.goto(B + 'onboarding.html'); pg.wait_for_selector('#ins-form')
    pg.select_option('#ins-form [name=ins_policy_type]', 'General liability'); pg.fill('#ins-form [name=ins_carrier]', 'Example Mutual')
    pg.fill('#ins-form [name=ins_policy_number]', 'GL-12345'); pg.fill('#ins-form [name=ins_per_occurrence]', '1000000'); pg.fill('#ins-form [name=ins_aggregate]', '2000000')
    pg.fill('#ins-form [name=ins_effective]', '2026-12-01'); pg.fill('#ins-form [name=ins_expires]', '2027-12-01')
    pg.click('#ins-form button'); pg.wait_for_timeout(300)
    check('insurance requires a certificate upload', 'upload your certificate' in pg.inner_text('#ins-msg'))
    pg.set_input_files('#coi', files=[{'name': 'coi.pdf', 'mimeType': 'application/pdf', 'buffer': b'%PDF-1.4 test'}])
    pg.click('#ins-form button'); pg.wait_for_timeout(500)
    o = pg.evaluate("window.__mockdb.doula_onboarding.find(x => x.user_id === 'u1')")
    check('certificate stored in private folder', (pg.evaluate('window.__uploaded') or '').startswith('u1/insurance-') and o['ins_coi_path'].endswith('.pdf'))
    check('insurance details saved', o['ins_carrier'] == 'Example Mutual' and o['ins_per_occurrence'] == 1000000)
    check('submit disabled until agreements and contact done', pg.locator('#sec-submit button[disabled]').count() == 1)

    # ---- Family intake ----
    seed(pg, session=False)
    pg.goto(B + 'doula.html?id=d1'); pg.wait_for_selector('article')
    check('profile has Request this doula button', pg.locator('a', has_text='Request this doula').count() == 1)
    pg.click('a:has-text("Request this doula")'); pg.wait_for_selector('#doula-card:not(.hidden)')
    check('requested doula shown on intake form', 'Angela Rivers' in pg.inner_text('#doula-card'))
    check('need options listed', pg.locator('#needs input').count() >= 15)
    pg.wait_for_function("document.querySelector('#family-doc').textContent.length > 100")
    for k, v in {'first_name': 'Maria', 'last_name': 'Lopez', 'city': 'Joplin', 'zip': '64801', 'phone': '417-555-0199', 'email': 'maria@example.com'}.items():
        pg.fill(f'#req-form [name={k}]', v)
    pg.select_option('#req-form [name=state]', 'MO'); pg.check('input[name=request_for][value=loved_one]')
    check('loved-one questions appear', pg.locator('#loved-one:not(.hidden)').count() == 1)
    pg.fill('[name=person_name]', 'Rosa'); pg.select_option('[name=person_relationship]', 'Parent'); pg.select_option('[name=timeframe]', 'weeks')
    pg.check('input[name=llb_account][value=no]'); pg.check('[name=llb_interest]')
    pg.check('[name=ack_disclosure]'); pg.check('[name=consent_contact]')
    pg.click('#req-form button'); pg.wait_for_timeout(300)
    check('at least one need required', 'at least one' in pg.inner_text('#req-msg'))
    pg.check('#needs input >> nth=0'); pg.check('#needs input >> nth=3')
    pg.click('#req-form button'); pg.wait_for_selector('#thanks:not(.hidden)')
    r = pg.evaluate('window.__mockdb.care_requests[0]')
    check('request saved with doula, needs, consents, disclosure version', r['requested_doula_id'] == 'd1' and len(r['needs']) == 2 and r['consent_share_with_doula'] is True
          and r['consent_contact'] is True and r['disclosure_version'] == '2026-12-03' and r['request_for'] == 'loved_one' and r['llb_interest'] is True)

    # Doula sees requests shared with them
    seed(pg, session=True, plan='member', extra={'care_requests': [{**r, 'requested_doula_id': 'u1', 'status': 'new', 'created_at': '2026-12-03T12:00:00Z', 'id': 'r1'}]})
    pg.goto(B + 'account.html'); pg.wait_for_selector('#care-requests:not(.hidden)')
    check('doula sees family request shared with them', 'Maria Lopez' in pg.inner_text('#care-requests'))
    check('account links to certification checklist', pg.locator('#certification a[href$="onboarding.html"]').count() == 1)
    check('hourly rate field on profile editor', pg.locator('#profile-form [name=hourly_rate]').count() == 1)

    # ---- Directory badges ----
    DIR2 = [{**DIRECTORY[0], 'insured': True, 'hourly_rate': 55, 'certified_until': '2027-12-03T00:00:00Z', 'badges': [{'course': 'Facilitating Legacy Work'}],
             'certificates': [{'course': 'Facilitating Legacy Work', 'expires': '2028-12-03', 'code': 'ABC'}]}]
    seed(pg, session=False, extra={'directory': DIR2})
    pg.goto(B + 'index.html'); pg.wait_for_selector('#results a')
    t = pg.inner_text('#results')
    check('directory card shows insured, rate, course badge', 'Insured' in t and '$55/hr' in t and '1 MWDA course' in t)
    pg.goto(B + 'doula.html?id=d1'); pg.wait_for_selector('article')
    t = pg.inner_text('article')
    check('profile shows certified-through date, insured, rate, course badge', 'Certified through' in t and 'Insured' in t and '$55 per hour' in t and '🎓 Facilitating Legacy Work' in t)

    # ---- Reviewer console ----
    seed(pg, session=True, plan='member')
    pg.goto(B + 'admin/index.html'); pg.wait_for_timeout(600)
    check('non-staff blocked from reviewer console', 'for MWDA reviewers' in pg.inner_text('#gate') and pg.locator('#view-doulas.hidden').count() == 1)
    LIST = [{'user_id': 'd1', 'name': 'Angela Rivers', 'email': 'angela@example.com', 'city': 'Joplin', 'state': 'MO', 'plan': 'member', 'cert_status': 'submitted',
             'certified': False, 'certified_until': None, 'id_status': 'verified', 'bg_status': 'consented', 'ins_status': 'submitted', 'ins_expires': '2027-12-01',
             'monitoring_alert_open': False, 'submitted_at': '2026-12-03T00:00:00Z', 'checklist': {}},
            {'user_id': 'd9', 'name': 'Done Doula', 'email': 'done@example.com', 'city': 'Tulsa', 'state': 'OK', 'plan': 'member', 'cert_status': 'certified',
             'certified': True, 'certified_until': '2027-12-03', 'id_status': 'verified', 'bg_status': 'clear', 'ins_status': 'verified', 'ins_expires': '2027-12-01',
             'monitoring_alert_open': False, 'submitted_at': None, 'checklist': {}}]
    DETAIL = {'email': 'angela@example.com', 'profile': {'first_name': 'Angela', 'last_name': 'Rivers', 'published': True, 'hourly_rate': 55},
              'onboarding': {'legal_first': 'Angela', 'legal_last': 'Rivers', 'home_city': 'Joplin', 'home_state': 'MO', 'personal_phone': '417-555-0101', 'id_status': 'verified',
                             'id_name_match': True, 'bg_status': 'consented', 'ins_status': 'submitted', 'ins_carrier': 'Example Mutual', 'ins_policy_type': 'General liability',
                             'ins_policy_number': 'GL-1', 'ins_per_occurrence': 1000000, 'ins_aggregate': 2000000, 'ins_effective': '2026-12-01', 'ins_expires': '2027-12-01',
                             'ins_coi_path': 'd1/insurance-1.pdf', 'cert_status': 'submitted'},
              'membership': {'plan': 'member', 'status': 'active', 'current_period_end': '2027-12-03'}, 'agreements': [], 'certificates': [], 'log': [],
              'checklist': {'membership': True, 'agreements': True, 'contact': True, 'identity': True, 'background': False, 'training': False, 'insurance': False, 'training_detail': []}, 'certified': False}
    seed(pg, session=True, plan='member', extra={'admin': {'list': LIST, 'detail': DETAIL, 'staff': [{'email': 'doula@example.com', 'role': 'admin'}]},
         'doula_screenings': [{'user_id': 'd1', 'answers': GOOD, 'eligible': True, 'flags': [], 'signed_name': 'Angela Rivers', 'created_at': '2026-12-02T00:00:00Z'}],
         'care_requests': [{**r}]})
    pg.goto(B + 'admin/index.html'); pg.wait_for_selector('#queue li button')
    check('needs-action queue hides finished doulas', pg.locator('#queue li button').count() == 1)
    pg.select_option('#filter', 'all'); check('all filter shows everyone', pg.locator('#queue li button').count() == 2)
    pg.click('#queue li button >> nth=0'); pg.wait_for_selector('#detail h2')
    t = pg.inner_text('#detail')
    check('detail shows private record, screening and insurance', '417-555-0101' in t and 'eligible' in t and 'Example Mutual' in t and 'Open certificate' in t)
    pg.locator('#detail select').first.select_option('clear'); pg.fill('#detail input[placeholder="Screening company"]', 'Checkr')
    pg.click('#detail button:has-text("Save background result")'); pg.wait_for_timeout(400)
    calls = pg.evaluate('window.__mockdb.admin.calls')
    check('background result recorded', calls and calls[-1][0] == 'mwda_admin_set_background' and calls[-1][1]['p_status'] == 'clear' and calls[-1][1]['p_vendor'] == 'Checkr')
    pg.click('#detail button:has-text("Verify insurance")'); pg.wait_for_timeout(400)
    check('insurance verified', pg.evaluate('window.__mockdb.admin.calls')[-1][1]['p_status'] == 'verified')
    pg.click('#detail button:has-text("Certify for 1 year")'); pg.wait_for_timeout(400)
    check('certify blocked when checklist incomplete', 'Not every requirement' in pg.inner_text('#detail'))
    pg.click('#tabs button:has-text("Family requests")'); pg.wait_for_selector('#view-requests li')
    check('family requests inbox lists request', 'Maria Lopez' in pg.inner_text('#view-requests') and 'Requested doula: Angela Rivers' in pg.inner_text('#view-requests'))
    pg.click('#tabs button:has-text("Reviewers")'); pg.wait_for_selector('#view-staff form')
    pg.fill('#view-staff input[type=email]', 'reviewer@example.com'); pg.click('#view-staff form button'); pg.wait_for_timeout(300)
    check('admin can add a reviewer', pg.evaluate('window.__mockdb.admin.calls')[-1] == ['mwda_admin_set_staff', {'p_email': 'reviewer@example.com', 'p_role': 'reviewer'}])

    br.close()

errs = [e for e in errors if 'favicon' not in e and 'Failed to load resource' not in e]
check('no JavaScript errors on any page', not errs)
for e in errs[:10]: print('   ', e)
print(f"\n{'ALL PASSED' if not fails else str(len(fails)) + ' FAILED'}")
srv.shutdown()
raise SystemExit(1 if fails else 0)
