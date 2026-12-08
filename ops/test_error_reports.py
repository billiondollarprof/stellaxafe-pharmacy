# test_error_reports.py
#
# Checks error_reports.py without calling Cloudflare: that it finds our notes
# in a log line, ignores everything else, and groups the same fault.

# unittest is Python's built in tool for writing tests.
import unittest

# json lets the tests build a log line the way Cloudflare can return it.
import json

# The functions being tested.
from error_reports import group_notes, note_from_event, report

# One note, as the Worker writes it.
NOTE = {
    "type": "client_error",
    "screen": "/patients/",
    "message": "TypeError: x is undefined",
    "where": ["/_next/static/chunks/main-abc.js:4:56"],
    "build": "da28609be9b29ea876a5c69223c66b176944d063",
    "browser": "Chrome Android",
}


class NoteFromEvent(unittest.TestCase):
    def test_reads_a_note_kept_as_a_dictionary(self):
        self.assertEqual(note_from_event({"source": NOTE})["screen"], "/patients/")

    def test_reads_a_note_kept_as_text_in_the_message(self):
        event = {"source": "", "$metadata": {"message": json.dumps(NOTE)}}
        self.assertEqual(note_from_event(event)["message"], "TypeError: x is undefined")

    def test_ignores_other_log_lines(self):
        self.assertIsNone(note_from_event({"source": {"type": "something else"}}))
        self.assertIsNone(note_from_event({"$metadata": {"message": "Call attention push for call 3"}}))

    def test_keeps_only_the_five_fields(self):
        leaky = dict(NOTE, extra="must never be printed")
        self.assertNotIn("extra", note_from_event({"source": leaky}))


class GroupAndReport(unittest.TestCase):
    def test_the_same_fault_is_one_row_with_a_count(self):
        note = note_from_event({"source": NOTE})
        other = dict(note, screen="/bills/")
        rows = group_notes([note, note, other])
        self.assertEqual([row["count"] for row in rows], [2, 1])
        self.assertEqual(rows[0]["builds"], "da28609")

    def test_no_faults_says_so(self):
        self.assertIn("No faults reported in the last 24 hours.", report("rhema-hospital", []))


if __name__ == "__main__":
    unittest.main()
