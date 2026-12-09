#!/usr/bin/env python3
"""Match cases to government PDFs listed in official Court or GPO records."""
import argparse
from collections import defaultdict
from datetime import datetime
import html
import re
from pathlib import Path
from urllib.parse import urljoin, urlparse
import xml.etree.ElementTree as ET

from build_scotus_justice_history import (
    ROOT, RELEASE, SCDB_CASE_SHA256, SERVING_SINCE, csv_zip, date_iso, save,
)

COURT='https://www.supremecourt.gov'
GPO='https://www.govinfo.gov'
MODS='{http://www.loc.gov/mods/v3}'
LINK='{http://www.w3.org/1999/xlink}href'
CITE=re.compile(r'^(\d{1,3})\s+U\.?\s*S\.?\s+(\d{1,4})$',re.I)
NO=re.compile(r'(?<![\w-])(?:\d{2}-\d{1,6}|\d{2}A\d{1,6})(?![\w-])',re.I)
SCOTUS_PDF=re.compile(r'^/opinions/(?:\d{2}pdf|preliminaryprint|boundvolumes)/[^/]+\.pdf$',re.I)
# Printed 2017 U.S. Reports citations missing in SCDB's citation column.
# The records are accepted only when each official case PDF also verifies
# that precise docket and date on its first two pages.
PROOF_CANDIDATES={
    '2014-064':'576-446', '2015-015':'577-82', '2015-059':'577-404',
    '2017-003':'583-281', '2017-005':'583-174', '2017-006':'583-48',
    '2017-008':'583-17', '2017-009':'583-109', '2017-013':'583-387',
    '2017-014':'583-71', '2017-016':'583-366', '2017-017':'583-244',
    '2017-019':'583-416', '2017-023':'583-202', '2017-026':'583-220',
    '2017-028':'583-149', '2017-029':'583-10', '2017-030':'583-1',
    '2017-032':'583-407', '2017-051':'583-33', '2017-053':'583-29',
    '2017-054':'583-133', '2017-055':'583-142',
}


def text(s):
    return ' '.join(html.unescape(re.sub(r'<[^>]+>',' ',s)).split())


def citation(s):
    match=CITE.fullmatch(text(s or ''))
    return (f'{int(match[1])}-{int(match[2])}' if match else None)


def docket_ids(s):
    value = text(s or '').replace('–','-').replace('—','-').replace('−','-')
    ordinary = {d.upper() for d in NO.findall(value)}
    ori = {f'ORIG-{int(x)}' for x in re.findall(r'(?<!\w)(?:\d{2}O0*([0-9]+))(?![0-9])',value,re.I)}
    ori |= {f'ORIG-{int(x)}' for x in re.findall(r'(?<![-0-9])([0-9]{1,4})\s*,?\s*orig(?:\.|inal\b)',value,re.I)}
    return ordinary|ori


def proof_match(case, directory):
    cite=PROOF_CANDIDATES.get(case['caseId'])
    if not cite:
        return None
    raw=directory/(cite+'.txt')
    if not raw.exists():
        return None
    content=' '.join(raw.read_text(encoding='utf-8').split('\x0c',1)[0].split())[:2400]
    d=datetime.strptime(date_iso(case['dateDecision']), '%Y-%m-%d').date()
    patterns=(f'{d:%B} {d.day}, {d.year}',f'{d:%b}. {d.day}, {d.year}')
    if not any(p.lower() in content.lower() for p in patterns):
        return None
    if not docket_ids(case['docket']).intersection(docket_ids(content)):
        return None
    return cite


def govinfo_full(path):
    pattern=re.compile(r'^id-USREPORTS-(\d{1,3})-(\d{1,4})$')
    root=ET.parse(path).getroot()
    if root.tag!=MODS+'mods':
        raise ValueError(f'Not a published GovInfo mods file: {path}')
    expected=path.stem
    found={}
    by_scdb={}
    for item in root.findall(MODS+'relatedItem'):
        if item.get('type')!='constituent':
            continue
        match=pattern.fullmatch(item.get('ID',''))
        if not match or match[1]!=expected:
            continue
        id_=match[1]+'-'+match[2]
        pdf=None
        for link_node in item.findall(MODS+'relatedItem'):
            if link_node.get('type')=='otherFormat':
                candidate=link_node.get(LINK,'')
                route=urlparse(candidate)
                leaf=f'USREPORTS-{id_}.pdf'
                if route.scheme=='https' and route.netloc=='www.govinfo.gov' and route.path.endswith('/pdf/'+leaf):
                    if re.fullmatch(rf'/content/pkg/USREPORTS-{re.escape(match[1])}(?:-{re.escape(match[2])})?/pdf/{re.escape(leaf)}',route.path):
                        pdf=candidate
                        break
        if pdf:
            found[id_]=pdf
            extension = item.find(MODS+'extension')
            if extension is not None:
                pid = extension.findtext(MODS+'docketId') or ''
                date_ = extension.findtext(MODS+'decisionDate')
                if re.fullmatch(r'\d{4}-\d{3,}-\d{2}',pid) and re.fullmatch(r'\d{4}-\d{2}-\d{2}',date_ or ''):
                    by_scdb[pid,date_] = pdf
    if not found:
        raise ValueError(f'No verified opinion granules in GovInfo volume {expected}.')
    return found, by_scdb


def govinfo(path):
    return govinfo_full(path)[0]


def court_opinions(path, term, kind):
    data=path.read_text(encoding='utf-8',errors='replace')
    expected=('Opinions of the Court' if kind=='merits' else 'Opinions Relating to Orders')+f' - {term}'
    if expected.lower() not in text(data).lower():
        return []
    rows=[]
    for raw in re.findall(r'<tr(?:\s[^>]*)?>(.*?)</tr>',data,re.S|re.I):
        cells=re.findall(r'<td(?:\s[^>]*)?>(.*?)</td>',raw,re.S|re.I)
        for n in (0,1):
            if len(cells)<n+3:
                continue
            when=text(cells[n])
            if not re.fullmatch(r'[0-9]{1,2}/[0-9]{1,2}/[0-9]{2,4}',when):
                continue
            a,b,c=when.split('/')
            if len(c)==2:
                c='20'+c if term>=2000 else '19'+c
            day=date_iso('/'.join((a,b,c)))
            numbers=docket_ids(cells[n+1])
            if not numbers:
                continue
            link=None
            for m in re.finditer(r'<a\s[^>]*?href\s*=\s*([\x22\x27])([^\x22\x27]+)\1',cells[n+2],re.I):
                href=urljoin(COURT,html.unescape(m[2]))
                parsed=urlparse(href)
                if parsed.scheme=='https' and parsed.netloc=='www.supremecourt.gov' and SCOTUS_PDF.fullmatch(parsed.path):
                    link=href
                    break  # Subsequent links are changed-page notices/revisions.
            if not link:
                continue
            cite=next((citation(c) for c in cells[n+3:] if citation(c)),None)
            for number in numbers:
                rows.append({'id':number,'date':day,'url':link,'kind':kind,'cite':cite,'term':term})
            break
    return rows


def build(cases, source):
    nowcases=[c for c in cases if date_iso(c['dateDecision'])>=SERVING_SINCE]
    requested_cites={citation(c['usCite']) for c in nowcases}
    requested_cites.discard(None)
    gpo={}
    gpo_by_id=defaultdict(set)
    failed_gpo={}
    for mod in sorted((source/'gpo').glob('*.xml')):
        try:
            vol_cite, vol_scdb = govinfo_full(mod)
            for c,url in vol_cite.items():
                if c in requested_cites or c in PROOF_CANDIDATES.values():
                    gpo[c]=url
            for docket_and_date,url in vol_scdb.items():
                gpo_by_id[docket_and_date].add(url)
        except (ET.ParseError,ValueError) as e:
            failed_gpo[mod.stem]=str(e)
    rows={}
    for folder,kind in [('slip','merits'),('order-opinions','order_opinion')]:
        for file in sorted((source/folder).glob('*.html')):
            term=2000+int(file.stem)
            parsed=court_opinions(file,term,kind)
            if parsed:
                rows[term,kind]=parsed
    byday=defaultdict(list)
    bycite=defaultdict(set)
    for incoming in rows.values():
        for r in incoming:
            byday[r['term'],r['id'],r['date']].append(r)
            if r['cite']:
                bycite[r['cite']].add(r['url'])
    rejected=defaultdict(list)
    by_case={}
    canonical_cites={}
    canonical_dates={}
    by_cite_output={}
    matches=defaultdict(list)
    how=defaultdict(int)
    examples={}
    for c in nowcases:
        cid=c['caseId']
        when=date_iso(c['dateDecision'])
        term=int(c['term'])
        cite=citation(c['usCite'])
        extracted=[]
        for d in docket_ids(c['docket']):
            extracted.extend(byday.get((term,d,when),[]))
        if extracted:
            # Prefer the merits case archive for the same docket date, using
            # order opinions for rows absent from that archive.
            filter_work=[m for m in extracted if m['kind']=='merits'] or extracted
            if cite:
                filter_work=[m for m in filter_work if m['cite']==cite] or filter_work
            extracted=filter_work
        urls={r['url'] for r in extracted}
        if (proof:=proof_match(c,source/'gpo-proof')) and proof in gpo:
            url=gpo[proof]
            how['govinfoPrintedDocketAndDate']+=1
            cite=proof
            vol,page=proof.split('-')
            canonical_cites[cid]=f'{vol} U.S. {page}'
        elif cid=='2021-002' and not urls:
            # For Mississippi v. Tennessee, SCDB reports November 21;
            # the Court's exact original docket and printed opinion report
            # November 22. Override only this audited one-day discrepancy.
            compare=byday.get((2021,'ORIG-143','2021-11-22'),[])
            compare=[r for r in compare if r['cite']=='595-15' and r['kind']=='merits']
            if len(compare)!=1:
                rejected['unmatched'].append([cid,term,c['docket'],when,c['usCite']])
                continue
            url=compare[0]['url']
            when=compare[0]['date']
            extracted=compare
            urls={url}
            cite='595-15'
            canonical_cites[cid]='595 U.S. 15'
            canonical_dates[cid]=when
            how['courtDocketAndCorrectedPrintedDate']+=1
        elif cite and cite in gpo:
            url=gpo[cite]
            how['govinfoCitation']+=1
        elif len(gpo_by_id[c['docketId'],when])==1:
            url=next(iter(gpo_by_id[c['docketId'],when]))
            how['govinfoDocketIdAndDate']+=1
        elif len(urls)==1:
            url=next(iter(urls))
            how['courtDocketAndDate']+=1
        elif cite and len(bycite[cite])==1:
            url=next(iter(bycite[cite]))
            how['courtCitation']+=1
        else:
            si='ambiguous' if len(urls)>1 else 'unmatched'
            rejected[si].append([cid,term,c['docket'],when,c['usCite']])
            continue
        by_case[cid]=url
        if cite:
            by_cite_output[cite]=url
        for r in extracted:
            if len(urls)==1:
                matches[f'{term}:{r["id"]}'].append({'date':when,'url':url})
        if cite:
            examples[cid]=[c['caseName'],cite,url]

    by_term_docket={}
    for k,v in matches.items():
        if len({(r['date'],r['url']) for r in v})==1:
            by_term_docket[k]=v[0]
    audit={
        'eligibleCases':len(nowcases),'officialLinks':len(by_case),'matchedUsing':dict(how),
        'govInfoPublishedVolumesInspected':len(list((source/'gpo').glob('*.xml')))-len(failed_gpo),
        'courtMeritsTerms':sorted(t for t,k in rows if k=='merits'),
        'courtOrderOpinionTerms':sorted(t for t,k in rows if k=='order_opinion'),
        'unmatchedOrAmbiguousCases':sum(map(len,rejected.values())),
    }
    output={
        'release':RELEASE,
        'sources':{
            'govInfo':'https://www.govinfo.gov/help/usreports',
            'court':'https://www.supremecourt.gov/opinions/opinions.aspx',
        },
        'coverage':audit,
        'byCitation':by_cite_output,
        'byTermDocket':by_term_docket,
        'byCaseId':by_case,
        'canonicalCitationsByCaseId':canonical_cites,
        'canonicalDecisionDatesByCaseId':canonical_dates,
    }
    return output, dict(audit, unlinked=dict(rejected), failedGovInfo=failed_gpo)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--source-dir',type=Path,default=ROOT/'source')
    p.add_argument('--output-dir',type=Path,default=ROOT/'data')
    args=p.parse_args()
    rows=csv_zip(args.source_dir/'case.zip',f'{RELEASE}_caseCentered_Citation.csv',SCDB_CASE_SHA256)
    out, audit=build(rows,args.source_dir)
    save(args.output_dir/'scotus-justice-official-opinions.json',out)
    save(args.source_dir/'official-opinions-by-case.json',out['byCaseId'])
    save(args.source_dir/'official-opinions-audit.json',audit)
    print(out['coverage'])


if __name__=='__main__':
    main()
