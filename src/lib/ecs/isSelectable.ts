import { type Entity, IsExcluded } from 'koota'

import * as traits from './traits'

/**
 * Whether a bulk selection, such as select all or a subtree pick, may take `entity`. Hidden
 * entities are left out, so a delete that follows never removes something out of view.
 */
export const isSelectable = (entity: Entity): boolean =>
	entity.has(traits.Name) &&
	!entity.has(IsExcluded) &&
	!entity.has(traits.NonSelectable) &&
	!entity.has(traits.Invisible) &&
	!entity.has(traits.InheritedInvisible)
