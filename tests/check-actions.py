"""Opt-in: create one disposable private board in an already signed-in test session.
Usage: python3 tests/check-actions.py /path/to/acdev PID_OR_vm [--new-window]
Do not use a real account. No write is retried or pre-existing board changed.
"""
import argparse
import json
import subprocess
import uuid

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('acdev')
p.add_argument('session')
p.add_argument('--new-window', action='store_true')
a = p.parse_args()
if not __debug__:
    raise SystemExit('Assertions must be enabled; omit -O')
if a.session != 'vm' and not a.session.isdecimal():
    raise SystemExit('Choose the test host PID or vm')

def call(name, /, **args):
    result = subprocess.run([a.acdev, 'action', 'wekan', name, '-', '--session', a.session],
                            input=json.dumps(args), capture_output=True, text=True, timeout=115)
    if result.returncode:
        raise RuntimeError(name + ': ' + (result.stdout or result.stderr))
    value = json.loads(result.stdout)
    if value.get('ok') is not True:
        raise ValueError(name + ' did not report ok')
    print('OK', name, flush=True)
    return value['output']

title = 'Action QA ' + uuid.uuid4().hex[:10]
board = call('create_wekan_board', title=title)['boardId']
assert any(row['boardId'] == board for row in call('list_wekan_boards')['boards'])
assert call('open_wekan_board', boardId=board)['title'] == title
left, right = (call('create_wekan_list', boardId=board, title=i)['listId'] for i in ['QA Left', 'QA Right'])
card, control = (call('create_wekan_card', boardId=board, listId=left, title=i)['cardId']
                 for i in ['QA Target', 'QA Control'])
assert call('move_wekan_card', cardId=card, destinationListId=right)['listId'] == right
date = '2026-12-11T01:00:00.000Z'
assert call('set_wekan_card_due_date', cardId=card, dueAt=date)['dueAt'] == date
label = call('create_wekan_label', boardId=board, name='QA Label', color='blue')['labelId']
assert label in call('label_wekan_card', cardId=card, labelId=label)['labelIds']
items = ['Check install', 'Check sync']
assert call('add_wekan_card_checklist', cardId=card, title='QA Checklist', items=items)['itemCount'] == 2
comment = call('add_wekan_card_comment', cardId=card, comment='QA Comment')['commentId']
png = ('iVBORw0KGgoAAAANSUhEUgAAADAAAAAgCAIAAADbtmxLAAAAN0lEQVR4nO3OQQ0AMAgEMKTgD1sTOhcc'
       'jyYV0Op5p1R8ICQkJJQeCAkJCaUHQkJCQumBkJDQsg9fhBpq30LlfwAAAABJRU5ErkJggg==')
att = call('add_wekan_card_attachment', cardId=card, filename='qa.png', mimeType='image/png', base64=png)
data = call('read_wekan_card', cardId=card)
assert data['listId'] == right and data['dueAt'] == date and label in data['labelIds']
assert any(c['title'] == 'QA Checklist' and sorted(i['title'] for i in c['items']) == sorted(items)
           for c in data['checklists'])
assert any(c['commentId'] == comment and c['text'] == 'QA Comment' for c in data['comments'])
assert any(f['attachmentId'] == att['attachmentId'] and f['name'] == 'qa.png' for f in data['attachments'])
lists = {l['listId']: [c['cardId'] for c in l['cards']] for l in call('read_wekan_board', boardId=board)['lists']}
assert lists[left] == [control] and lists[right] == [card]
f = call('filter_wekan_board_by_label', boardId=board, labelId=label)
assert [c['cardId'] for c in f['cards']] == [card]
if a.new_window:
    assert call('open_wekan_board', boardId=board, newWindow=True)['boardId'] == board
print('PASS 15 distinct actions plus persisted result checks; separate-window action ' +
      ('confirmed' if a.new_window else 'not requested'))
