from flask_socketio import SocketIO

from app.engine.rooms import RoomManager

# async_mode is auto-detected: eventlet in production (see run.py), threading in tests.
socketio = SocketIO(cors_allowed_origins="*")
rooms = RoomManager()
