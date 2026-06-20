"""
GestureFly - Configuration File
Defines constants, calibration parameters, thresholds, and server settings.
"""

import os

# ==============================================================================
# Camera & Frame Settings
# ==============================================================================
CAMERA_INDEX = 0          # Default system webcam
FRAME_WIDTH = 640         # OpenCV capture frame width
FRAME_HEIGHT = 480        # OpenCV capture frame height
FLIP_WEBCAM = True        # Mirror webcam feed for intuitive control mapping

# ==============================================================================
# MediaPipe Hands Settings
# ==============================================================================
MAX_NUM_HANDS = 2             # Track up to 2 hands (necessary for 2-handed gestures)
MIN_DETECTION_CONFIDENCE = 0.7  # Higher value reduces false positives
MIN_TRACKING_CONFIDENCE = 0.7   # Higher value maintains smoother tracking

# ==============================================================================
# Gesture Recognition Thresholds (Normalized Coordinates / Ratios)
# ==============================================================================
# Vertical wrist thresholds (y-coordinates: 0 is top, 1 is bottom)
# To move UP, the wrist should be in the top portion of the screen
WRIST_UP_THRESHOLD = 0.35     # Wrist Y < 0.35 (top 35% of frame)
# To move DOWN, the wrist should be in the bottom portion of the screen
WRIST_DOWN_THRESHOLD = 0.65   # Wrist Y > 0.65 (bottom 35% of frame)

# Palm tilt threshold (in degrees)
# Tilt is calculated using the vector from wrist (landmark 0) to middle finger knuckle (landmark 9)
# An angle of -90 degrees is pointing straight up.
TILT_LEFT_THRESHOLD = -105.0   # Tilted left if angle is more negative than -105 deg (e.g. -115 deg)
TILT_RIGHT_THRESHOLD = -75.0   # Tilted right if angle is less negative than -75 deg (e.g. -65 deg)

# Finger folding detection: distance threshold relative to hand size
# We measure distances between tips and joints relative to the distance between wrist (0) and middle knuckle (9)
FINGER_FOLD_THRESHOLD_RATIO = 0.6

# Gesture verification cooldown / confirmation frame threshold
# Helps prevent fluttering commands due to momentary tracking glitches
GESTURE_DEBOUNCE_FRAMES = 3

# ==============================================================================
# WebSocket Server Settings
# ==============================================================================
WS_HOST = "127.0.0.1"
WS_PORT = 8000
WS_ENDPOINT = "/ws"

# ==============================================================================
# Logging Settings
# ==============================================================================
LOG_FORMAT = "%(asctime)s - %(name)s - %(levelname)s - %(message)s"
DEBUG_MODE = True
