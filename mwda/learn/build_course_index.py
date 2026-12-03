"""Build course.json (ordered lesson list) from each SCORM 1.2 imsmanifest.xml.
Run: python3 mwda/learn/build_course_index.py"""
import json, pathlib, xml.etree.ElementTree as ET
ROOT = pathlib.Path(__file__).parent / 'courses'
ADL = '{http://www.adlnet.org/xsd/adlcp_rootv1p2}'
for course in sorted(p for p in ROOT.iterdir() if p.is_dir()):
    r = ET.parse(course / 'imsmanifest.xml').getroot()
    ns = {'c': r.tag.split('}')[0].strip('{')}
    res = {x.get('identifier'): x for x in r.iterfind('.//c:resources/c:resource', ns)}
    org = r.find('.//c:organizations/c:organization', ns)
    items = []
    def walk(node, depth):
        for it in node.findall('c:item', ns):
            rs = res.get(it.get('identifierref'))
            title = it.findtext('c:title', '', ns).strip()
            if rs is not None:
                st = (rs.get(ADL + 'scormtype') or rs.get(ADL + 'scormType') or '').lower()
                items.append({'id': it.get('identifier'), 'title': title, 'href': rs.get('href'), 'depth': depth, 'sco': st == 'sco'})
            walk(it, depth + 1)
    walk(org, 0)
    (course / 'course.json').write_text(json.dumps({'title': org.findtext('c:title', '', ns).strip(), 'items': items}, indent=1, ensure_ascii=False))
    print(course.name, len(items), 'items', sum(i['sco'] for i in items), 'SCOs')
