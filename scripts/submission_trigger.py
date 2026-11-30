"""Resolve a submission from GitHub metadata, never from a fork artifact."""
import json
import os
import re
from pathlib import Path
from urllib.parse import urlencode

from plugin_approval import CHECK_NAME, api

INTAKE_PATH = ".github/workflows/submission-intake.yml"
INTAKE_NAME = "Plugin submission intake"


def current_submission(pull, sha, repository_id, branch):
    head = pull.get("head") or {}
    base = pull.get("base") or {}
    return (pull.get("state") == "open" and base.get("ref") == "main"
            and head.get("sha") == sha and head.get("ref") == branch
            and (head.get("repo") or {}).get("id") == repository_id)


def resolve(event_name, event, repo, request=api):
    if event_name == "workflow_run":
        run = event.get("workflow_run") or {}
        source = run.get("head_repository") or {}
        repo_owner = (source.get("owner") or {}).get("login")
        sha, branch, repo_id = run.get("head_sha"), run.get("head_branch"), source.get("id")
        if (event.get("action") != "completed" or run.get("event") != "pull_request"
                or run.get("name") != INTAKE_NAME or run.get("path") != INTAKE_PATH
                or not isinstance(sha, str) or not re.fullmatch(r"[a-f0-9]{40}", sha)
                or not repo_owner or not branch or not repo_id):
            return None
        # A fork run may not include a PR number. Resolve by the source branch,
        # then require the source repository ID and current PR HEAD to match.
        query = urlencode({"state": "open", "base": "main", "head": f"{repo_owner}:{branch}"})
        pulls = request(f"{repo}/pulls?{query}")
        candidates = [p for p in pulls if current_submission(p, sha, repo_id, branch)]
        if len(candidates) != 1:
            return None
        return candidates[0]["number"], sha
    if event_name == "issue_comment":
        issue = event.get("issue") or {}
        if not issue.get("pull_request"):
            return None
        raw = issue.get("number")
    elif event_name == "workflow_dispatch":
        raw = (event.get("inputs") or {}).get("number")
    else:
        return None
    if not re.fullmatch(r"[1-9][0-9]{0,9}", str(raw)):
        return None
    return int(raw), ""


# Match the source integration pinned by the protected main ruleset.
REQUIRED_APP_ID = 5875506


def scheduled_targets(repo, request=api):
    query = urlencode({"state": "open", "base": "main", "per_page": 100,
                       "sort": "created", "direction": "asc"})
    pages = request(f"{repo}/pulls?{query}", paginate=True)
    targets = []
    check_query = urlencode({"check_name": CHECK_NAME, "filter": "latest", "per_page": 100})
    for pulls in pages:
        for pull in pulls:
            if pull.get("draft") or pull.get("state") != "open" or pull["base"]["ref"] != "main":
                continue
            head = pull["head"]["sha"]
            if not re.fullmatch(r"[a-f0-9]{40}", head):
                continue
            checks = request(f"{repo}/commits/{head}/check-runs?{check_query}")
            if any(c.get("name") == CHECK_NAME and (c.get("app") or {}).get("id") == REQUIRED_APP_ID
                   for c in checks["check_runs"]):
                continue
            targets.append({"number": pull["number"], "head": head})
            if len(targets) == 20:
                return targets
    return targets


def main():
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    repo = f"repos/{os.environ['GITHUB_REPOSITORY']}"
    event_name = os.environ["GITHUB_EVENT_NAME"]
    if event_name == "schedule":
        targets = scheduled_targets(repo)
    else:
        selection = resolve(event_name, event, repo)
        targets = [{"number": selection[0], "head": selection[1]}] if selection else []
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        print("targets=" + json.dumps(targets, separators=(",", ":")), file=output)


if __name__ == "__main__":
    main()
