from flask import Flask

from app.config import Config


def create_app(config_class: type = Config):
    app = Flask(__name__, template_folder="templates", static_folder="static")
    app.config.from_object(config_class)

    from app.extensions import socketio
    from app.web import bp

    app.register_blueprint(bp)
    socketio.init_app(app)

    from app import realtime  # noqa: F401  (registers Socket.IO handlers)

    return app, socketio
