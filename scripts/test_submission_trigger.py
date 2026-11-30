from copy import deepcopy
from unittest.mock import Mock
from urllib.parse import parse_qs, urlsplit

import pytest

from submission_trigger import CHECK_NAME, INTAKE_NAME, INTAKE_PATH, REQUIRED_APP_ID, resolve, scheduled_targets

REPO = "repos/owner/market"
HEAD = "a" * 40


def fork_event():
    return {"action": "completed", "workflow_run": {
        "name": INTAKE_NAME, "path": INTAKE_PATH, "event": "pull_request",
        "head_repository": {"id": 31, "owner": {"login": "author"}},
        "head_branch": "feature/a&b", "head_sha": HEAD,
        "pull_requests": [], "conclusion": "failure",
    }}


def pull():
    return {"number": 123, "state": "open", "base": {"ref": "main"}, "head": {
        "ref": "feature/a&b", "sha": HEAD, "repo": {"id": 31},
    }}


def test_fork_without_pr_number_is_resolved_from_metadata_not_conclusion():
    request = Mock(return_value=[pull()])
    assert resolve("workflow_run", fork_event(), REPO, request) == (123, HEAD)
    url = urlsplit(request.call_args.args[0])
    assert url.path == REPO + "/pulls"
    assert parse_qs(url.query) == {"state": ["open"], "base": ["main"], "head": ["author:feature/a&b"]}


@pytest.mark.parametrize("change", [
    {"head_sha": "a" * 39}, {"head_branch": None}, {"head_repository": None},
    {"name": "Lookalike"}, {"path": ".github/workflows/other.yml"},
    {"event": "push"},
])
def test_other_or_invalid_signal_is_ignored(change):
    event = fork_event()
    event["workflow_run"].update(change)
    request = Mock()
    assert resolve("workflow_run", event, REPO, request) is None
    request.assert_not_called()


@pytest.mark.parametrize("path,value", [
    (("head", "sha"), "b" * 40), (("head", "repo"), {"id": 32}),
    (("head", "ref"), "other"), (("base", "ref"), "release"), (("state",), "closed"),
])
def test_stale_or_nonmatching_pr_is_ignored(path, value):
    candidate = pull()
    target = candidate[path[0]] if len(path) > 1 else candidate
    target[path[-1]] = value
    assert resolve("workflow_run", fork_event(), REPO, Mock(return_value=[candidate])) is None


def test_ambiguous_or_missing_pr_is_ignored():
    assert resolve("workflow_run", fork_event(), REPO, Mock(return_value=[])) is None
    assert resolve("workflow_run", fork_event(), REPO, Mock(return_value=[pull(), deepcopy(pull())])) is None


def test_manual_and_authorization_comment_routes_are_preserved():
    request = Mock()
    assert resolve("workflow_dispatch", {"inputs": {"number": "123"}}, REPO, request) == (123, "")
    assert resolve("issue_comment", {"issue": {"number": 123, "pull_request": { "url": "pr" }}}, REPO, request) == (123, "")
    assert resolve("issue_comment", {"issue": {"number": 123}}, REPO, request) is None
    assert resolve("workflow_dispatch", {"inputs": {"number": "1; exit"}}, REPO, request) is None
    request.assert_not_called()

def test_schedule_only_fills_missing_exact_head_checks_from_required_app():
    candidates = [pull() for _ in range(4)]
    for i, candidate in enumerate(candidates):
        candidate["number"] += i
        candidate["head"]["sha"] = str(i + 1) * 40
    candidates[3]["draft"] = True
    same_name = lambda app: {"name": CHECK_NAME, "app": {"id": app}}
    request = Mock(side_effect=[
        [candidates[:2], candidates[2:]],
        {"check_runs": [same_name(REQUIRED_APP_ID)]},
        {"check_runs": [same_name(123)]},
        {"check_runs": []},
    ])
    assert scheduled_targets(REPO, request) == [
        {"number": 124, "head": "2" * 40}, {"number": 125, "head": "3" * 40},
    ]
    assert request.call_count == 4
    assert request.call_args_list[0].kwargs == {"paginate": True}
