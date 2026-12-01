---
'@viamrobotics/visualization': patch
---

A model drawing whose model is unchanged updates in place instead of respawning, so a snapshot sequence or draw service that streams new poses no longer reloads its GLTF assets on every update.
