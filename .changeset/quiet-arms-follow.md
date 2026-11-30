---
'@viamrobotics/visualization': minor
---

The move panel shows a ghost of the whole arm while you drag the move gizmo, on the arm or on a frame it carries such as a camera, posed by IK in the browser as an estimate. When the target settles, the panel plans the move automatically, and the plan's trajectory replaces the estimate, parked on its last frame. The Move and Preview tabs merge into one panel with one Move button. It runs the drawn plan when one is ready, and otherwise plans and moves on the machine. A line under the button says which it will do. When the estimate cannot reach the target, a label beside the target in the scene says so, such as "Likely out of reach · 42 mm, 12°", and the travel distance shows on the line to the target. The estimate does not check self-collision.
