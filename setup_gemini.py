"""One-time local setup. Uses Python's standard library and one small Gemini request."""
import getpass
import http.client
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import warnings

ROOT = Path(__file__).resolve().parent
HOST = "generativelanguage.googleapis.com"
MODEL = "gemini-3.1-flash-lite"


class SetupError(Exception):
    """Only fixed, key-free messages should be shown to the operator."""


def ask_for_key():
    if not sys.stdin.isatty():
        raise SetupError("Open a terminal and run setup there. Input redirection is disabled.")
    with warnings.catch_warnings():
        # Do not fall back to visible input if the terminal cannot hide it.
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass("Paste your Gemini API key here (hidden), then press Enter. ").strip()
        except getpass.GetPassWarning:
            raise SetupError("This terminal cannot hide input. Try a regular terminal.") from None


def check_reply(key, model):
    prompt = 'Return the JSON object {"status":"OK"} and nothing else.'
    body = json.dumps({
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0},
    })
    connection = http.client.HTTPSConnection(HOST, timeout=25)
    try:
        connection.request("POST", f"/v1beta/models/{model}:generateContent", body=body,
                           headers={"Content-Type": "application/json", "x-goog-api-key": key})
        response = connection.getresponse()
        if response.status != 200:
            reason = {
                400: "Check the key and model settings.",
                401: "Authentication failed. Wait a minute if the key is new, then retry.",
                403: "Check project permissions and Gemini API access.",
                404: "This model is unavailable for your project.",
                429: "Quota or rate limit reached. Check the project's free quota and try later.",
                503: "Gemini is busy. Please try later.",
            }.get(response.status, "Request failed. Please try later.")
            # Raw error bodies may contain request details. Never display them.
            raise SetupError(f"HTTP {response.status}. {reason}")
        data = json.loads(response.read(262144))
        parts = data["candidates"][0]["content"]["parts"]
        answer = "".join(p.get("text", "") for p in parts if not p.get("thought"))
        if json.loads(answer).get("status") != "OK":
            raise ValueError
    except (OSError, http.client.HTTPException):
        raise SetupError("Cannot reach Google. Check internet access and the system clock.") from None
    except (AttributeError, KeyError, TypeError, ValueError, IndexError):
        raise SetupError("Google did not return the expected test reply. Retry later.") from None
    finally:
        connection.close()


def read_env(path):
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise SetupError("The .env path must be a regular file.")
    return path.read_bytes() if path.exists() else None


def configure(root, key):
    if not re.fullmatch(r"[A-Za-z0-9._~+/=-]+", key):
        raise SetupError("Paste only the key, without quotes or spaces.")
    path = root / ".env"
    original = read_env(path)
    text = (original or b"").decode("utf-8-sig")
    model = MODEL
    already_set = False
    for line in text.splitlines():
        match = re.match(r"""^\s*(?:export\s+)?['"]?(GEMINI_API_KEY|GEMINI_MODEL)['"]?\s*=\s*(.*)$""", line)
        if not match:
            continue
        name, raw = match.groups()
        value = raw.split("#", 1)[0].strip().strip("'\"")
        if name == "GEMINI_MODEL":
            model = value
        elif value:
            if value != key:
                raise SetupError("An existing .env key was found. No replacement was made.")
            already_set = True
        else:
            already_set = False
    if os.getenv("GEMINI_API_KEY", key).strip() != key:
        raise SetupError("A different GEMINI_API_KEY is already set in your shell.")
    model = os.getenv("GEMINI_MODEL", model).strip()
    if not re.fullmatch(r"[A-Za-z0-9._-]+", model):
        raise SetupError("Check GEMINI_MODEL in the environment.")
    check_reply(key, model)
    if already_set:
        return "Gemini OK. The same key is already configured."
    newline = "\r\n" if "\r\n" in text else "\n"
    if text and not text.endswith(("\n","\r")):
        text += newline
    data = (text + "GEMINI_API_KEY=" + key + newline).encode("utf-8")
    handle, name = tempfile.mkstemp(dir=root, prefix=".env.setup-")
    try:
        with os.fdopen(handle, "wb") as stream:
            stream.write(data)
        if read_env(path) != original:
            raise SetupError("The .env file changed during the test. Retry setup.")
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)
    return "Gemini OK. Saved to the local .env file."


def main():
    print("Artisan AI | Gemini setup")
    print("Use a Free Tier project for the demo. This sends one small test to Google.")
    print("If it succeeds, the secret is saved in this project's .env. Keep that file private.")
    try:
        if not (ROOT / "backend/app/config.py").is_file():
            raise SetupError("Extract the full project first and run setup from the Artisan-AI folder.")
        key = ask_for_key()
        if not key:
            raise SetupError("Cancelled.")
        print("Checking Gemini...")
        print(configure(ROOT, key))
        print("Restart the backend. Open Ask AI and turn on Use Gemini.")
        return 0
    except SetupError as exc:
        print("Setup stopped.", exc)
    except (KeyboardInterrupt, EOFError):
        print("\nCancelled.")
    except (OSError, UnicodeError):
        print("Check that the project directory is writable and .env uses UTF-8.")
    except Exception:
        print("Setup stopped. No private error details were printed.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
