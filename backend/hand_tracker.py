"""
GestureFly - Hand Tracker Module
Wraps MediaPipe Hands API to perform robust multi-hand landmark extraction.
"""

import cv2
import mediapipe as mp
import sys
import os
from typing import Tuple, List, Dict, Any, Optional
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from config import MAX_NUM_HANDS, MIN_DETECTION_CONFIDENCE, MIN_TRACKING_CONFIDENCE
from utils import setup_logger

logger = setup_logger("hand_tracker")

class HandTracker:
    """
    Handles initialization of MediaPipe Hands model, processes webcam frames
    to detect hands, draws landmark connections, and parses raw landmark coordinates.
    """
    def __init__(self):
        # Initialize MediaPipe Hands solution
        self.mp_hands = mp.solutions.hands
        self.hands = self.mp_hands.Hands(
            static_image_mode=False,
            max_num_hands=MAX_NUM_HANDS,
            model_complexity=1,
            min_detection_confidence=MIN_DETECTION_CONFIDENCE,
            min_tracking_confidence=MIN_TRACKING_CONFIDENCE
        )
        # Initialize MediaPipe drawing utility
        self.mp_draw = mp.solutions.drawing_utils
        self.mp_draw_styles = mp.solutions.drawing_styles
        self.results = None

    def process_frame(self, frame) -> Tuple[Any, List[Dict[str, Any]]]:
        """
        Processes an RGB/BGR frame, runs detection, draws overlay, and extracts hand details.
        
        Args:
            frame: OpenCV BGR Image.
            
        Returns:
            annotated_frame: Frame with hand landmarks and lines drawn.
            detected_hands: List of dictionaries containing landmarks and hand information.
        """
        # Convert image to RGB (MediaPipe expects RGB)
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        
        # Process frame
        self.results = self.hands.process(rgb_frame)
        
        detected_hands = []
        annotated_frame = frame.copy()
        
        if self.results.multi_hand_landmarks:
            for idx, hand_landmarks in enumerate(self.results.multi_hand_landmarks):
                # Determine handedness (Left vs Right hand)
                # Note: MediaPipe handedness is mirrored by default, but we correct for it in config/display
                handedness_info = self.results.multi_handedness[idx].classification[0]
                label = handedness_info.label  # "Left" or "Right"
                score = handedness_info.score
                
                # Append hand information to list
                detected_hands.append({
                    "landmarks": hand_landmarks.landmark,  # 21 landmarks
                    "handedness": label,
                    "confidence": score
                })
                
                # Draw the landmarks on the frame
                self.mp_draw.draw_landmarks(
                    annotated_frame,
                    hand_landmarks,
                    self.mp_hands.HAND_CONNECTIONS,
                    self.mp_draw_styles.get_default_hand_landmarks_style(),
                    self.mp_draw_styles.get_default_hand_connections_style()
                )
                
        return annotated_frame, detected_hands

    def get_landmark_pixel_coords(self, landmarks, frame_width: int, frame_height: int) -> List[Tuple[int, int]]:
        """
        Converts normalized landmarks to pixel coordinates based on frame dimensions.
        """
        pixel_coords = []
        for lm in landmarks:
            cx, cy = int(lm.x * frame_width), int(lm.y * frame_height)
            pixel_coords.append((cx, cy))
        return pixel_coords

    def close(self):
        """Cleans up MediaPipe resources."""
        self.hands.close()
        logger.info("MediaPipe Hands resource closed successfully.")
