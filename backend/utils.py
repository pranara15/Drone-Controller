"""
GestureFly - Utility Functions
Helper methods for mathematics, coordinate processing, smoothing, and logging.
"""

import math
import logging
import sys
import os
from typing import Tuple, List
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from config import LOG_FORMAT, DEBUG_MODE

# ==============================================================================
# Logging Configuration
# ==============================================================================
def setup_logger(name: str) -> logging.Logger:
    """Configures and returns a styled logger for the specified module name."""
    logger = logging.getLogger(name)
    logger.setLevel(logging.DEBUG if DEBUG_MODE else logging.INFO)
    
    # Avoid duplicate handlers if already initialized
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        formatter = logging.Formatter(LOG_FORMAT)
        handler.setFormatter(formatter)
        logger.addHandler(handler)
        
    return logger

logger = setup_logger("utils")

# ==============================================================================
# Mathematical Operations
# ==============================================================================
def calculate_distance_2d(p1: Tuple[float, float], p2: Tuple[float, float]) -> float:
    """Calculates the Euclidean distance between two 2D points."""
    return math.sqrt((p1[0] - p2[0])**2 + (p1[1] - p2[1])**2)

def calculate_distance_3d(p1: Tuple[float, float, float], p2: Tuple[float, float, float]) -> float:
    """Calculates the Euclidean distance between two 3D points."""
    return math.sqrt((p1[0] - p2[0])**2 + (p1[1] - p2[1])**2 + (p1[2] - p2[2])**2)

def calculate_vector_angle_degrees(p1: Tuple[float, float], p2: Tuple[float, float]) -> float:
    """
    Calculates the angle of the vector p1 -> p2 relative to the positive x-axis,
    returned in degrees ranging from -180 to 180.
    In OpenCV/MediaPipe screen space, the y-axis increases downwards.
    """
    dx = p2[0] - p1[0]
    dy = p2[1] - p1[1]  # Remember: y increases downwards!
    
    # Calculate angle in radians, then convert to degrees
    angle_rad = math.atan2(dy, dx)
    angle_deg = math.degrees(angle_rad)
    
    return angle_deg

# ==============================================================================
# Landmark Analysis Helpers
# ==============================================================================
def get_hand_scale_reference(landmarks) -> float:
    """
    Returns a scale reference representing hand size in the frame.
    Calculates the 2D distance between the wrist (Landmark 0) and the
    middle finger MCP/knuckle (Landmark 9).
    This value is used to normalize coordinate thresholds to account
    for the hand's distance from the camera.
    """
    wrist = (landmarks[0].x, landmarks[0].y)
    middle_mcp = (landmarks[9].x, landmarks[9].y)
    return calculate_distance_2d(wrist, middle_mcp)

# ==============================================================================
# Filtering & Smoothing Helpers
# ==============================================================================
class ExponentialMovingAverage:
    """
    Implements a simple Exponential Moving Average filter for coordinate smoothing.
    Formula: S_t = alpha * Y_t + (1 - alpha) * S_{t-1}
    """
    def __init__(self, alpha: float = 0.3):
        self.alpha = max(0.0, min(1.0, alpha))
        self.value = None

    def update(self, value: float) -> float:
        if self.value is None:
            self.value = value
        else:
            self.value = self.alpha * value + (1.0 - self.alpha) * self.value
        return self.value

    def reset(self):
        self.value = None
