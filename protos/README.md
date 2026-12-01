# Viam Visualization Draw API - Protocol Buffers

This directory contains the Protocol Buffer (protobuf) definitions for the Viam Visualization Draw API v1.

## Overview

The Draw API provides message definitions for visualizing motion planning data in 3D space, including geometric shapes, robot transforms, and scene configuration.

## Proto Files

- `draw/v1/drawing.proto`: Defines primitive drawing shapes and complex geometries.
- `draw/v1/metadata.proto`: Contains metadata for shapes.
- `draw/v1/scene.proto`: Defines scene configuration and rendering settings.
- `draw/v1/snapshot.proto`: The top-level message that represents a complete scene snapshot.
- `draw/v1/transforms.proto`: Wrapper for Viam's common Transform messages (maintained for backwards compatibility).

## Code Generation

The protos use separate buf templates for different languages:

- **`buf.gen.go.yaml`**: Go code generation using `protoc-gen-go`, outputs:
  - `draw/v1/`
- **`buf.gen.typescript.yaml`**: TypeScript code generation using Buf's ES plugin, outputs:
  - `src/lib/buf`

### Generate Code

**Generate both Go and TypeScript** (update dependencies, format, lint, then generate):

```bash
pnpm proto
```

### Other Commands

```bash
pnpm proto:gen-go       # Generate Go only
pnpm proto:gen-ts       # Generate TypeScript only
pnpm proto:lint         # Lint proto files
pnpm proto:format       # Format proto files
pnpm proto:format-check # Check proto formatting (no writes)
pnpm proto:clean        # Remove generated TypeScript
pnpm proto:dep-update   # Move buf.lock to the latest dependency versions
```

## Dependencies

The Draw API depends on:

- **`buf.build/viamrobotics/api`**: Provides common Viam types
- **`buf.build/googleapis/googleapis`**: Provides standard Google types

### Pinned Dependencies

`buf.lock` pins each dependency to a registry commit. `buf generate` resolves imports through that pin, and `include_imports` generates code for the imported Viam types, so the lock alone decides which Viam API the generated code sees. Buf caches fetched modules, so generation works offline once they are cached.

**Update to a newer Viam API:**

```bash
pnpm proto:dep-update
```

Commit the changed `buf.lock`. CI caches generated code by `buf.lock`, so code that needs a newer API type fails in CI until the lock moves. `pnpm proto` runs this update first.

`protos/vendor/` is no longer created. `buf.yaml` still excludes it, so a copy left over from the old vendoring step cannot collide with the pinned dependency. Delete it with `rm -rf protos/vendor`.
