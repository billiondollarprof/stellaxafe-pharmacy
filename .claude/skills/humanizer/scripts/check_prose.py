# check_prose.py
#
# What this file does:
#   It reads prose files (Markdown, HTML, SVG pictures, plain text) and fails if it finds
#   a writing rule broken that a computer can see for itself:
#     1. an em dash or an en dash, typed or written as an HTML code;
#     2. a hyphen with a space on each side, used as a dash;
#     3. a banned word, such as a client's name in a book.
#   Anthony's rule is "no em dashes, ever", and a rule that a script checks
#   cannot be forgotten. The humanizer skill still does the reading; this
#   script only catches what can be counted.
#
# How to run it:
#   python3 .claude/skills/humanizer/scripts/check_prose.py FILE_OR_FOLDER ...
#   python3 .claude/skills/humanizer/scripts/check_prose.py book-1 --banned book-1/banned-words.txt
#
# What it must never do:
#   Change any file. It only reads and reports.
#   Check code: code blocks in Markdown, and style and script parts of HTML,
#   are skipped, because a minus sign in code is not a dash.
#
# Master copy: the Rhema repository, .claude/skills/humanizer/scripts/.
# Change it there first, then copy it out (see check_master.py).


# ===== 1. Bring in the tools we need =====

# "sys" lets the script tell the computer "I failed" or "I passed" at the end.
import sys

# "re" is the toolbox for regular expressions (patterns that find text).
import re

# "argparse" reads the words typed after the script's name on the command line.
import argparse

# "Path" is a tool for finding and reading files.
from pathlib import Path


# ===== 2. Settings =====

# The kinds of file this script reads. Anything else is skipped.
FILE_ENDINGS = [".md", ".html", ".htm", ".svg", ".txt"]

# Folders that are never read: other people's code and build output.
SKIP_FOLDERS = ["node_modules", ".git", "dist", "vendor", ".next", "out"]

# A dictionary (a list of pairs: the thing, and its name) of the forbidden
# characters and the HTML codes that draw them.
FORBIDDEN = {
    "\u2014": "em dash",
    "\u2013": "en dash",
    "&mdash;": "em dash (HTML code)",
    "&ndash;": "en dash (HTML code)",
    "&#8212;": "em dash (HTML code)",
    "&#8211;": "en dash (HTML code)",
}

# A hyphen with a space on each side, between two words, is a dash in
# disguise. "\w" means a letter or a number.
SPACED_HYPHEN = re.compile(r"\w - \w")


# ===== 3. Take the code out, keep the prose =====

# This function blanks out the parts of a Markdown file that are code, so
# only the prose is checked. Lines are kept (as empty lines) so the line
# numbers in the report stay right.
def prose_lines_from_markdown(text):
    lines = []
    # True while we are inside a fenced code block (between ``` lines).
    inside_code = False
    for line in text.splitlines():
        # A line starting with ``` opens or closes a code block.
        if line.strip().startswith("```"):
            inside_code = not inside_code
            lines.append("")
            continue
        if inside_code:
            lines.append("")
            continue
        # Inline code sits between single backticks. Remove it.
        line = re.sub(r"`[^`]*`", "", line)
        # A list item may start with "- ". That hyphen is a bullet, not a dash.
        line = re.sub(r"^\s*- ", "", line)
        lines.append(line)
    return lines


# This function does the same for HTML: style and script parts are code,
# and tags are not prose either.
def prose_lines_from_html(text):
    # A small helper: replace a match with the same number of line breaks,
    # so the line numbers do not move.
    def keep_line_breaks(match):
        return "\n" * match.group(0).count("\n")

    # re.S lets "." match across line breaks; re.I ignores capital letters.
    text = re.sub(r"<style.*?</style>", keep_line_breaks, text, flags=re.S | re.I)
    text = re.sub(r"<script.*?</script>", keep_line_breaks, text, flags=re.S | re.I)
    text = re.sub(r"<!--.*?-->", keep_line_breaks, text, flags=re.S)
    # Tags (anything between < and >) become a space.
    text = re.sub(r"<[^>]*>", lambda m: " " + keep_line_breaks(m), text, flags=re.S)
    return text.splitlines()


# ===== 4. The check itself =====

# This function reads one file and returns a list of the problems found.
def find_problems_in_file(file_path, banned_words):
    problems = []
    text = file_path.read_text(encoding="utf-8", errors="replace")

    # Choose how to find the prose, by the kind of file.
    # SVG pictures are tags too, with their words between the tags.
    if file_path.suffix in [".html", ".htm", ".svg"]:
        lines = prose_lines_from_html(text)
    elif file_path.suffix == ".md":
        lines = prose_lines_from_markdown(text)
    else:
        lines = text.splitlines()

    # enumerate gives each line together with its number, starting at 1.
    for line_number, line in enumerate(lines, start=1):
        where = f"{file_path}:{line_number}"
        # Rule 1: forbidden characters.
        for character, name in FORBIDDEN.items():
            if character in line:
                problems.append(f"{where}: {name}. Use a comma, a colon or a full stop.")
        # Rule 2: a hyphen used as a dash.
        if SPACED_HYPHEN.search(line):
            problems.append(f"{where}: a hyphen used as a dash (' - ').")
        # Rule 3: banned words, matched as whole words, any capital letters.
        for word in banned_words:
            if re.search(r"\b" + re.escape(word) + r"\b", line, flags=re.I):
                problems.append(f"{where}: banned word '{word}'.")
    return problems


# This function turns the files and folders typed in into a list of files.
def files_to_check(paths):
    found = []
    for path in paths:
        path = Path(path)
        if path.is_file():
            found.append(path)
            continue
        # rglob("*") walks through every file in the folder and its folders.
        for file in sorted(path.rglob("*")):
            if any(part in SKIP_FOLDERS for part in file.parts):
                continue
            if file.is_file() and file.suffix in FILE_ENDINGS:
                found.append(file)
    return found


# This function reads the banned words file: one word or name per line.
# Lines starting with # are notes, and empty lines are skipped.
def read_banned_words(banned_file):
    if banned_file is None:
        return []
    words = []
    for line in Path(banned_file).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            words.append(line)
    return words


# ===== 5. Run it =====

def main():
    parser = argparse.ArgumentParser(description="Check prose for dashes and banned words.")
    parser.add_argument("paths", nargs="+", help="files or folders to check")
    parser.add_argument("--banned", help="a file with one banned word or name per line")
    arguments = parser.parse_args()

    banned_words = read_banned_words(arguments.banned)
    # The banned words file itself is allowed to hold the names.
    banned_file = Path(arguments.banned).resolve() if arguments.banned else None

    all_problems = []
    files = files_to_check(arguments.paths)
    for file in files:
        if banned_file and file.resolve() == banned_file:
            continue
        all_problems.extend(find_problems_in_file(file, banned_words))

    if all_problems:
        for problem in all_problems:
            print(problem)
        print(f"\n{len(all_problems)} problem(s) in {len(files)} file(s).")
        sys.exit(1)

    print(f"Prose check passed: {len(files)} file(s), no dashes, no banned words.")


# This line means: run main() only when the file is run directly.
if __name__ == "__main__":
    main()
