"""
GestureFly - Gesture Classifier Module
Classifies hand landmarks into specific flight commands using geometric heuristics.
"""

import sys
import os
from typing import List, Dict, Any, Tuple
import math
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from config import (
    WRIST_UP_THRESHOLD,
    WRIST_DOWN_THRESHOLD,
    TILT_LEFT_THRESHOLD,
    TILT_RIGHT_THRESHOLD,
    FINGER_FOLD_THRESHOLD_RATIO
)
from utils import (
    calculate_distance_2d,
    calculate_vector_angle_degrees,
    get_hand_scale_reference,
    setup_logger
)

logger = setup_logger("gesture_classifier")

class GestureClassifier:
    """
    Analyzes normalized hand landmarks to classify hand shapes and positions
    into virtual drone flight commands.
    """
    def __init__(self):
        # We can store state if we want to smooth transitions, but the main loop handles debouncing
        pass

    def is_finger_extended(self, landmarks, finger_idx: int, hand_scale: float) -> bool:
        """
        Determines if a specific finger is extended or folded.
        
        Fingers map:
        0: Thumb
        1: Index
        2: Middle
        3: Ring
        4: Pinky
        """
        wrist = landmarks[0]
        
        if finger_idx == 0:  # Thumb
            # Thumb is extended if its tip (4) is far from the index MCP (5)
            # relative to the hand scale.
            thumb_tip = landmarks[4]
            index_mcp = landmarks[5]
            dist = calculate_distance_2d((thumb_tip.x, thumb_tip.y), (index_mcp.x, index_mcp.y))
            # Also check if it's pointing away from wrist (4 to 0 distance is greater than 2 to 0 distance)
            thumb_mcp = landmarks[2]
            dist_tip_wrist = calculate_distance_2d((thumb_tip.x, thumb_tip.y), (wrist.x, wrist.y))
            dist_mcp_wrist = calculate_distance_2d((thumb_mcp.x, thumb_mcp.y), (wrist.x, wrist.y))
            
            return dist > (0.4 * hand_scale) and dist_tip_wrist > dist_mcp_wrist

        else:  # Index (1), Middle (2), Ring (3), Pinky (4)
            # Map finger index to landmark IDs: (PIP, TIP)
            finger_lms = {
                1: (6, 8),    # Index
                2: (10, 12),  # Middle
                3: (14, 16),  # Ring
                4: (18, 20)   # Pinky
            }
            pip_idx, tip_idx = finger_lms[finger_idx]
            
            pip = landmarks[pip_idx]
            tip = landmarks[tip_idx]
            
            dist_tip_wrist = calculate_distance_2d((tip.x, tip.y), (wrist.x, wrist.y))
            dist_pip_wrist = calculate_distance_2d((pip.x, pip.y), (wrist.x, wrist.y))
            
            # The tip is farther from the wrist than the PIP joint when extended.
            # In a fold, the tip curls in, making it closer to the wrist than the PIP joint.
            return dist_tip_wrist > dist_pip_wrist

    def get_hand_state(self, hand_data: Dict[str, Any]) -> Dict[str, Any]:
        """
        Extracts structural features of a single hand:
        - Hand scale reference
        - Individual finger extension states (boolean list)
        - Hand tilt angle
        - Wrist vertical position
        """
        landmarks = hand_data["landmarks"]
        hand_scale = get_hand_scale_reference(landmarks)
        
        # Determine extension of all 5 fingers
        fingers_extended = [self.is_finger_extended(landmarks, i, hand_scale) for i in range(5)]
        
        # Calculate palm tilt angle using wrist (0) and middle MCP (9)
        wrist = (landmarks[0].x, landmarks[0].y)
        middle_mcp = (landmarks[9].x, landmarks[9].y)
        tilt_angle = calculate_vector_angle_degrees(wrist, middle_mcp)
        
        # Wrist vertical position
        wrist_y = landmarks[0].y
        
        return {
            "scale": hand_scale,
            "fingers_extended": fingers_extended,
            "tilt_angle": tilt_angle,
            "wrist_y": wrist_y,
            "handedness": hand_data["handedness"]
        }

    def classify_single_hand(self, hand_state: Dict[str, Any]) -> str:
        """
        Classifies the gesture of a single hand into a command.
        
        Possible Outputs:
        - SPEED_UP (Thumbs up: thumb extended, rest folded, pointing up)
        - TAKE_OFF (Open palm, neutral position and orientation)
        - MOVE_UP (Open palm, wrist high)
        - MOVE_DOWN (Open palm, wrist low)
        - TURN_LEFT (Open palm, tilted left)
        - TURN_RIGHT (Open palm, tilted right)
        - HOVER (Closed fist)
        - UNKNOWN (No match)
        """
        fingers = hand_state["fingers_extended"]
        wrist_y = hand_state["wrist_y"]
        tilt = hand_state["tilt_angle"]
        
        # 1. Closed Fist -> HOVER
        # All 5 fingers are folded (or at least the 4 main fingers are folded)
        if not any(fingers[1:]):
            # If thumb is also folded, it's a solid fist
            if not fingers[0]:
                return "HOVER"
            # Thumbs Up check (Thumb extended, other fingers folded) -> MOVE_UP
            else:
                return "MOVE_UP"

        # 2. Open Palm Check (At least Index, Middle, Ring, Pinky are extended)
        is_open_palm = all(fingers[1:])
        
        if is_open_palm:
            # Check for Wrist height first (MOVE_UP / MOVE_DOWN)
            if wrist_y < WRIST_UP_THRESHOLD:
                return "MOVE_UP"
            elif wrist_y > WRIST_DOWN_THRESHOLD:
                return "MOVE_DOWN"
            
            # Check for Tilt (TURN_LEFT / TURN_RIGHT)
            # Straight up is -90. If hand is tilted left, angle is more negative than -105.
            # If hand is tilted right, angle is less negative than -75.
            if tilt < TILT_LEFT_THRESHOLD:
                return "TURN_LEFT"
            elif tilt > TILT_RIGHT_THRESHOLD:
                return "TURN_RIGHT"
            
            # If open palm but no tilt or height threshold crossed -> MOVE_UP
            return "MOVE_UP"

        return "HOVER"  # Default fallback for ambiguous single hand gestures

    def classify(self, detected_hands: List[Dict[str, Any]]) -> str:
        """
        Evaluates detected hands and outputs a consolidated flight command.
        
        Multi-hand gestures:
        - Two Closed Fists -> LAND
        - Two Open Palms -> MOVE_FORWARD
        
        Single-hand gestures:
        - Classifies the primary hand (if multiple hands, checks if they match,
          otherwise defaults to the first detected hand).
        """
        num_hands = len(detected_hands)
        
        if num_hands == 0:
            return "HOVER"
            
        # Parse hand states
        hand_states = [self.get_hand_state(hand) for hand in detected_hands]
        
        if num_hands >= 2:
            # Check multi-hand gestures
            hand1_fingers = hand_states[0]["fingers_extended"]
            hand2_fingers = hand_states[1]["fingers_extended"]
            
            hand1_open = all(hand1_fingers[1:])
            hand2_open = all(hand2_fingers[1:])
            
            hand1_closed = not any(hand1_fingers[1:])
            hand2_closed = not any(hand2_fingers[1:])
            
            if hand1_open and hand2_open:
                return "MOVE_FORWARD"
            elif hand1_closed and hand2_closed:
                return "LAND"
                
        # Fallback to single hand classification (use the first hand or hand with higher confidence)
        return self.classify_single_hand(hand_states[0])
