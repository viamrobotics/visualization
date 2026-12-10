---
"@viamrobotics/visualization": patch
---

Every Build mode edit saves through setConfigProperty: new components, attribute and appearance changes, and added modules. Deleting a component still rewrites the part config, since setConfigProperty cannot remove one.
