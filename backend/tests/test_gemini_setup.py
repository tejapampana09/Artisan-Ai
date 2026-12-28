"""The setup tests use a fake transport. Never call Google or load real keys."""
from pathlib import Path
from unittest.mock import Mock

import pytest
from dotenv import dotenv_values

import setup_gemini as setup


FAKE = "example-unit-test-credential"
REPLY = b'{"candidates":[{"content":{"parts":[{"text":"{\\"status\\":\\"OK\\"}"}]}}]}'


@pytest.fixture
def transport(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    connection = Mock()
    response = connection.getresponse.return_value
    response.status = 200
    response.read.return_value = REPLY
    factory = Mock(return_value=connection)
    monkeypatch.setattr(setup.http.client, "HTTPSConnection", factory)
    return factory, connection, response


def test_save_only_after_reply(tmp_path,transport):
    factory, connection, _ = transport
    path = tmp_path / ".env"
    path.write_bytes(b"# local\r\nGEMINI_API_KEY=\r\nOTHER_FIELD=keep")
    assert "Gemini OK" in setup.configure(tmp_path, FAKE)
    factory.assert_called_once_with("generativelanguage.googleapis.com",timeout=25)
    args, kwargs = connection.request.call_args
    assert args == ("POST","/v1beta/models/gemini-3.1-flash-lite:generateContent")
    assert FAKE not in str(args) and FAKE not in kwargs["body"]
    assert kwargs["headers"]["x-goog-api-key"] == FAKE
    assert dotenv_values(path) == {"OTHER_FIELD":"keep","GEMINI_API_KEY":FAKE}
    assert path.read_bytes().startswith(b"# local\r\n")
    before = path.read_bytes()
    assert "already configured" in setup.configure(tmp_path, FAKE)
    assert before == path.read_bytes()


@pytest.mark.parametrize("code",[302,400,401,403,404,429,503])
def test_failed_response_never_changes_dotenv_or_prints_key(tmp_path,transport,monkeypatch,capsys,code):
    _, connection, response = transport
    response.status = code
    response.read.return_value = FAKE.encode()
    path = tmp_path / ".env"
    path.write_bytes(b"OTHER=value\n")
    (tmp_path/"backend/app").mkdir(parents=True)
    (tmp_path/"backend/app/config.py").touch()
    monkeypatch.setattr(setup,"ROOT",tmp_path)
    monkeypatch.setattr(setup,"ask_for_key",lambda: FAKE)
    assert setup.main()==1
    captured = capsys.readouterr()
    assert str(code) in captured.out
    assert FAKE not in captured.out + captured.err
    assert path.read_bytes()==b"OTHER=value\n"
    response.read.assert_not_called()
    connection.request.assert_called_once()


def test_wrong_key_or_existing_config_is_preserved(tmp_path,transport):
    factory, _, _ = transport
    path = tmp_path / ".env"
    path.write_text("GEMINI_API_KEY=existing\n")
    with pytest.raises(setup.SetupError):
        setup.configure(tmp_path, FAKE)
    assert path.read_text()=="GEMINI_API_KEY=existing\n"
    factory.assert_not_called()


def test_offline_and_invalid_replies_cannot_save(tmp_path,transport):
    _, connection, response = transport
    response.read.return_value = b'{"candidates":[]}'
    with pytest.raises(setup.SetupError):
        setup.configure(tmp_path, FAKE)
    connection.request.side_effect = TimeoutError(FAKE)
    with pytest.raises(setup.SetupError) as error:
        setup.configure(tmp_path, FAKE)
    assert FAKE not in str(error.value)
    assert not list(tmp_path.iterdir())


def test_private_prompt_and_first_run(tmp_path,transport,monkeypatch,capsys):
    (tmp_path/"backend/app").mkdir(parents=True)
    (tmp_path/"backend/app/config.py").touch()
    monkeypatch.setattr(setup,"ROOT",tmp_path)
    monkeypatch.setattr(setup,"ask_for_key",lambda: FAKE)
    assert setup.main()==0
    captured=capsys.readouterr()
    assert "Gemini OK" in captured.out
    assert FAKE not in captured.out+captured.err
    assert dotenv_values(tmp_path/".env")["GEMINI_API_KEY"]==FAKE
    assert not list(tmp_path.glob(".env.setup-*"))


def test_key_never_in_gemini_url():
    app=Path(__file__).resolve().parents[1]/"app"
    for module in app.rglob("*.py"):
        assert "generateContent?key=" not in module.read_text(encoding="utf-8"), module.name
