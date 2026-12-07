"""Export only Theodor's own prompts (verbatim) + attached images + answers to Claude's multiple-choice
questions from Claude Code session logs into Markdown files, one per day.

Usage: python3 -I export_prompts.py <out_dir> <session.jsonl> [<session.jsonl> ...]

Kept:     text Theodor typed or pasted, images he attached, his picks in AskUserQuestion dialogs, slash commands.
Dropped:  Claude's replies and tool calls, tool output, harness-inserted notes (isMeta), the compaction
          summary, and context the editor adds automatically (<ide_opened_file>, <ide_selection>, <system-reminder>).
"""
import base64
import json
import re
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

TZ = ZoneInfo('America/New_York')
AUTO_TAGS = re.compile(r'<(ide_opened_file|ide_selection|system-reminder)>.*?</\1>\s*', re.S)
PASTE = re.compile(r'<pasted_content[^>]*>\n?(.*?)\n?</pasted_content[^>]*>', re.S)
EXT = {'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp'}


def fence(text: str) -> str:
    """Code fence longer than any backtick run inside, so the text renders exactly as typed."""
    longest = max((len(m) for m in re.findall(r'`+', text)), default=0)
    f = '`' * max(3, longest + 1)
    return f'{f}text\n{text}\n{f}'


def load(paths):
    rows = []
    for p in paths:
        for line in open(p, encoding='utf-8'):
            try:
                d = json.loads(line)
            except json.JSONDecodeError:
                continue
            if d.get('type') == 'user' and d.get('timestamp'):
                rows.append(d)
    rows.sort(key=lambda d: d['timestamp'])
    return rows


def main(out: Path, paths):
    (out / 'images').mkdir(parents=True, exist_ok=True)
    days = defaultdict(list)  # date -> list of markdown sections
    n_prompt = n_answer = n_image = 0

    for d in load(paths):
        when = datetime.fromisoformat(d['timestamp'].replace('Z', '+00:00')).astimezone(TZ)
        stamp = when.strftime('%b %-d, %Y · %-I:%M %p ET')

        # Answers to Claude's multiple-choice questions (stored as a tool result).
        r = d.get('toolUseResult')
        if isinstance(r, dict) and 'answers' in r:
            n_answer += 1
            parts = [f'### Answer {n_answer} · {stamp}\n']
            notes = r.get('annotations') or {}
            for q in r.get('questions', []):
                question = q['question']
                parts.append(f'**Claude asked:** {question}\n')
                parts.append('Options: ' + ' · '.join(f'“{o["label"]}”' for o in q.get('options', [])) + '\n')
                picked = r['answers'].get(question, '(no answer)')
                parts.append('**Theodor picked:**\n\n' + fence(picked) + '\n')
                note = (notes.get(question) or {}).get('notes')
                if note:
                    parts.append('**Theodor’s note:**\n\n' + fence(note) + '\n')
            days[when.date()].append('\n'.join(parts))
            continue

        if r is not None or d.get('isMeta') or d.get('isCompactSummary'):
            continue
        content = d['message']['content']
        blocks = [{'type': 'text', 'text': content}] if isinstance(content, str) else content
        if any(b.get('type') == 'tool_result' for b in blocks):
            continue

        texts, images = [], []
        for b in blocks:
            if b.get('type') == 'text':
                t = AUTO_TAGS.sub('', b['text'])
                if t.startswith('<local-command-stdout>'):
                    t = ''
                cmd = re.search(r'<command-name>(.*?)</command-name>', t)
                if cmd:
                    args = re.search(r'<command-args>(.*?)</command-args>', t, re.S)
                    t = (cmd.group(1) + ' ' + (args.group(1).strip() if args else '')).strip()
                t = PASTE.sub(lambda m: m.group(1), t).strip()
                if t:
                    texts.append(t)
            elif b.get('type') == 'image' and b.get('source', {}).get('type') == 'base64':
                n_image += 1
                ext = EXT.get(b['source'].get('media_type'), 'png')
                name = f'{when:%Y%m%d-%H%M}-{n_image:02d}.{ext}'
                (out / 'images' / name).write_bytes(base64.b64decode(b['source']['data']))
                images.append(name)
        if not texts and not images:
            continue

        n_prompt += 1
        section = [f'### Prompt {n_prompt} · {stamp}\n']
        for t in texts:
            section.append(fence(t) + '\n')
        for name in images:
            section.append(f'![Screenshot attached by Theodor](images/{name})\n')
        days[when.date()].append('\n'.join(section))

    index = ['# Theodor’s prompts to Claude Code\n',
             'Every message I (Theodor) sent to Claude Code while building Weigh In, **verbatim**, with the screenshots',
             'I attached and the options I picked when Claude asked me multiple-choice questions. Claude wrote all of',
             'the code; these prompts are my side of the conversation. Times are US Eastern.\n',
             'Not included: Claude’s replies and tool output, and context the editor attaches automatically',
             '(which file I had open). Exported from the local Claude Code session logs with `export_prompts.py`.\n']
    for day in sorted(days):
        fname = f'{day:%Y-%m-%d}.md'
        body = [f'# {day:%A, %B %-d, %Y}\n', '[← All days](README.md)\n'] + days[day]
        (out / fname).write_text('\n'.join(body), encoding='utf-8')
        index.append(f'- [{day:%B %-d, %Y}]({fname}) · {len(days[day])} entries')
    (out / 'README.md').write_text('\n'.join(index) + '\n', encoding='utf-8')
    print(f'{n_prompt} prompts, {n_answer} answers, {n_image} images -> {out}')


if __name__ == '__main__':
    main(Path(sys.argv[1]), sys.argv[2:])
