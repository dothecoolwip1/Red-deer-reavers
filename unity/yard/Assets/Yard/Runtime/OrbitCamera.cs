using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.EnhancedTouch;
using Touch = UnityEngine.InputSystem.EnhancedTouch.Touch;

namespace Reavers.Yard
{
    /// <summary>The visitor's view: drag to turn, pinch or scroll to zoom. It circles a point on the fighter and never goes
    /// under the floor. Sized for a phone held upright first; a wide screen simply sees more yard.</summary>
    [RequireComponent(typeof(Camera))]
    public sealed class OrbitCamera : MonoBehaviour
    {
        public Vector3 target = new Vector3(0f, 0.94f, 0f);
        public float yaw = 13f, pitch = 4f, distance = 4.2f;
        public float minDistance = 1.1f, maxDistance = 9f;
        public float minPitch = -8f, maxPitch = 75f;
        /// <summary>Degrees turned for a drag right across the shorter side of the picture.</summary>
        public float turn = 220f;
        public float ease = 12f;

        float goalYaw, goalPitch, goalDistance;
        Vector3 goalTarget;
        float pinch;
        Camera view;

        void Awake()
        {
            view = GetComponent<Camera>();
            goalYaw = yaw; goalPitch = pitch; goalDistance = distance; goalTarget = target;
        }

        void OnEnable() { EnhancedTouchSupport.Enable(); }
        void OnDisable() { EnhancedTouchSupport.Disable(); }

        /// <summary>Moves the view to look at a fighter of this height from the front, a little to one side.</summary>
        public void Frame(float height, bool now)
        {
            goalTarget = new Vector3(0f, height * 0.52f, 0f);
            minDistance = height * 0.6f;
            maxDistance = height * 5f;
            goalDistance = Mathf.Clamp(Fit(height * 1.32f), minDistance, maxDistance);
            if (now) { target = goalTarget; distance = goalDistance; yaw = goalYaw; pitch = goalPitch; }
        }

        /// <summary>How far back the camera stands for this much height to fill the picture, allowing for a narrow screen.</summary>
        public float Fit(float tall)
        {
            var half = Mathf.Tan(view.fieldOfView * 0.5f * Mathf.Deg2Rad);
            var narrow = Mathf.Max(1f, 0.95f / Mathf.Max(view.aspect, 0.3f));
            return tall * narrow / (2f * half);
        }

        public void Spin(float degrees) { goalYaw += degrees; }

        void Update()
        {
            var scale = turn / Mathf.Max(1f, Mathf.Min(Screen.width, Screen.height));
            var touches = Touch.activeTouches;
            if (touches.Count == 1)
            {
                var d = touches[0].delta;
                goalYaw += d.x * scale;
                goalPitch -= d.y * scale;
                pinch = 0f;
            }
            else if (touches.Count >= 2)
            {
                var apart = Vector2.Distance(touches[0].screenPosition, touches[1].screenPosition);
                if (pinch > 1f && apart > 1f) goalDistance *= pinch / apart;
                pinch = apart;
            }
            else
            {
                pinch = 0f;
                var mouse = Mouse.current;
                if (mouse != null)
                {
                    if (mouse.leftButton.isPressed)
                    {
                        var d = mouse.delta.ReadValue();
                        goalYaw += d.x * scale;
                        goalPitch -= d.y * scale;
                    }
                    var wheel = mouse.scroll.ReadValue().y;
                    if (Mathf.Abs(wheel) > 0.01f) goalDistance *= Mathf.Pow(0.9f, Mathf.Sign(wheel));
                }
            }
            goalPitch = Mathf.Clamp(goalPitch, minPitch, maxPitch);
            goalDistance = Mathf.Clamp(goalDistance, minDistance, maxDistance);

            var k = 1f - Mathf.Exp(-ease * Time.unscaledDeltaTime);
            yaw = Mathf.Lerp(yaw, goalYaw, k);
            pitch = Mathf.Lerp(pitch, goalPitch, k);
            distance = Mathf.Lerp(distance, goalDistance, k);
            target = Vector3.Lerp(target, goalTarget, k);
            Place();
        }

        void Place()
        {
            var rotation = Quaternion.Euler(pitch, yaw + 180f, 0f);
            var position = target - rotation * Vector3.forward * distance;
            if (position.y < 0.05f) position.y = 0.05f;
            transform.SetPositionAndRotation(position, Quaternion.LookRotation(target - position, Vector3.up));
        }
    }
}
