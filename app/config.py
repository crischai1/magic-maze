import os


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-change-me")
    JSON_SORT_KEYS = False
    SEND_FILE_MAX_AGE_DEFAULT = 0
