"""Offline tests for the native guest replay's filter and close checks; no VM is opened."""
import os
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch

class FilterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp=tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        with patch.dict(os.environ, WEKAN_DISPOSABLE_GUEST='1', WEKAN_QA_OUTPUT=tmp.name):
            suite=runpy.run_path(str(Path(__file__).with_name('guest-semantic-two-rounds.py')))
            cls.matches=staticmethod(suite['filter_snapshot_matches'])
            cls.winop=staticmethod(suite['winop'])

    def tree(self,control=False,target=False,focus=True):
        return '\n'.join(['- region "列表: Inbox" [w1.1]',
            *(['  - link "Control" [w1.2]'] if control else []),
            '- region "列表: Done" [w1.3]',
            *(['  - link "Focus" [w1.4]'] if focus else []),
            *(['  - link "Drop target" [w1.5]'] if target else [])])

    def test_named_card_and_two_witnesses(self):
        self.assertTrue(self.matches(self.tree(), True))
        self.assertTrue(self.matches(self.tree(True,True), False))
        for tree in [self.tree(True), self.tree(target=True), self.tree(focus=False),
                     self.tree().replace('列表: Inbox','其他区域'), self.tree()+'\ntoo many elements', '']:
            with self.subTest(tree=tree): self.assertFalse(self.matches(tree,True))
    def test_label_change_cannot_disguise_unfiltered_card(self):
        tree=self.tree(True,True).replace('link "Control"', 'link "New accessible name: Control"')
        self.assertFalse(self.matches(tree,True))
        self.assertFalse(self.matches(self.tree(True),False))
    def test_card_in_wrong_list_is_not_success(self):
        tree=self.tree().replace('列表: Inbox','TEMP').replace('列表: Done','列表: Inbox').replace('TEMP','列表: Done')
        self.assertFalse(self.matches(tree,True))

    def test_close_reply_lost_only_after_verified_absence(self):
        from unittest.mock import Mock
        err=RuntimeError('act: the page went away (it reloaded or loaded another document)')
        send=Mock(side_effect=err)
        with patch.dict(self.winop.__globals__,call=send,windows=lambda:['w8'],note=lambda msg:None):
            self.winop('w7','close')
            send.assert_called_once_with('act','w7','close')
            with self.assertRaises(RuntimeError): self.winop('w7','raise')
        with patch.dict(self.winop.__globals__,call=send,windows=lambda:['w7'],note=lambda msg:None):
            with patch('time.monotonic',side_effect=[0,0,6]),patch('time.sleep'):
                with self.assertRaises(RuntimeError): self.winop('w7','close')
    def test_other_close_errors_are_not_ignored(self):
        from unittest.mock import Mock
        with patch.dict(self.winop.__globals__,call=Mock(side_effect=RuntimeError('permission denied')),windows=lambda:[],note=lambda msg:None):
            with self.assertRaisesRegex(RuntimeError,'permission denied'): self.winop('w7','close')

if __name__=='__main__': unittest.main()
