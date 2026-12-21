# check_master.py
#
# What this file does:
#   It checks that this repository's copy of the humanizer skill is the same
#   as the master copy in the Rhema repository. The humanizer sits in many of
#   Anthony's repositories, and copies drift apart when one is improved and
#   the others are forgotten. This check makes the drift visible.
#
#   What must match: everything in SKILL.md above the line that starts with
#   MARKER (below), and every file in the scripts folder. What may differ:
#   the project's own rules, below that line.
#
# How to run it (from the root of any repository that has the skill):
#   python3 .claude/skills/humanizer/scripts/check_master.py
#
#   It looks for the master in a Rhema folder next to this repository first
#   (../Rhema or ../rhema), then asks GitHub for it with the gh tool
#   (Rhema's testing branch). If neither works, it says so and fails.
#
# How to fix a difference:
#   Improve the master in Rhema first. Then copy the part above the MARKER
#   line, and the scripts folder, into this repository. Never improve a copy
#   alone: the next copy over would lose the improvement.
#
# What it must never do:
#   Change any file. It only reads and reports.


# ===== 1. Bring in the tools we need =====

import sys
import subprocess
from pathlib import Path


# ===== 2. Settings =====

# The line that splits the shared text (above) from the project's own
# rules (below). It is an HTML comment, so it does not show when read.
MARKER = "<!-- MASTER COPY ENDS HERE"

# Where the skill sits inside any repository.
SKILL_FOLDER = Path(".claude/skills/humanizer")

# The files that must be the same in every copy, as paths inside the skill.
SHARED_SCRIPTS = ["scripts/check_prose.py", "scripts/check_master.py"]

# The repository and branch that hold the master copy, on GitHub.
MASTER_REPOSITORY = "billiondollarprof/rhema"
MASTER_BRANCH = "testing"


# ===== 3. Read the master copy =====

# This function returns the text of one master file, or None if it cannot
# be found. It tries a Rhema folder next to this one, then GitHub.
def read_master_file(path_inside_skill):
    for folder_name in ["Rhema", "rhema"]:
        local = Path("..") / folder_name / SKILL_FOLDER / path_inside_skill
        if local.is_file():
            return local.read_text(encoding="utf-8")

    # subprocess.run starts another program (here: gh, the GitHub tool) and
    # waits for it. The header asks GitHub for the raw file, not JSON.
    address = (
        f"repos/{MASTER_REPOSITORY}/contents/{SKILL_FOLDER}/{path_inside_skill}"
        f"?ref={MASTER_BRANCH}"
    )
    try:
        result = subprocess.run(
            ["gh", "api", "-H", "Accept: application/vnd.github.raw", address],
            capture_output=True,
            text=True,
            timeout=60,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    return result.stdout


# This function keeps only the shared part of a SKILL.md: the lines above
# the MARKER line. It returns None if the marker is missing.
def shared_part(skill_text):
    lines = skill_text.splitlines()
    for number, line in enumerate(lines):
        if line.startswith(MARKER):
            return "\n".join(lines[:number]).rstrip() + "\n"
    return None


# ===== 4. Compare =====

def main():
    problems = []

    # Inside Rhema itself, this copy is the master: nothing to compare.
    if Path.cwd().name.lower() == "rhema":
        print("This is the master copy (Rhema). Nothing to compare.")
        return

    own_skill = (SKILL_FOLDER / "SKILL.md").read_text(encoding="utf-8")
    master_skill = read_master_file("SKILL.md")
    if master_skill is None:
        print("Could not read the master copy from ../Rhema or from GitHub.")
        sys.exit(1)

    own_shared = shared_part(own_skill)
    master_shared = shared_part(master_skill)
    if own_shared is None:
        problems.append("SKILL.md here has no MASTER COPY ENDS HERE line.")
    elif master_shared is None:
        problems.append("The master SKILL.md has no MASTER COPY ENDS HERE line.")
    elif own_shared != master_shared:
        problems.append("SKILL.md above the marker differs from the master in Rhema.")

    for path_inside_skill in SHARED_SCRIPTS:
        own_file = SKILL_FOLDER / path_inside_skill
        master_text = read_master_file(path_inside_skill)
        if not own_file.is_file():
            problems.append(f"{path_inside_skill} is missing here.")
        elif master_text is None:
            problems.append(f"{path_inside_skill} could not be read from the master.")
        elif own_file.read_text(encoding="utf-8") != master_text:
            problems.append(f"{path_inside_skill} differs from the master in Rhema.")

    if problems:
        for problem in problems:
            print(problem)
        print("\nCopy the master from Rhema (see the header of this file).")
        sys.exit(1)

    print("The humanizer here is the same as the master in Rhema.")


if __name__ == "__main__":
    main()
