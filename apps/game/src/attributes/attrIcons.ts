/**
 * ART-1 attribute icons (20 pt) for UX-1..3 slots.
 */
import type { ImageSourcePropType } from 'react-native';
import type { CoreKey, SecKey } from '@botore/domain';

import attrStr from '../../assets/attr-icons-v1.2/png/attr-str-20.png';
import attrSpd from '../../assets/attr-icons-v1.2/png/attr-spd-20.png';
import attrAgi from '../../assets/attr-icons-v1.2/png/attr-agi-20.png';
import attrSta from '../../assets/attr-icons-v1.2/png/attr-sta-20.png';
import attrQa from '../../assets/attr-icons-v1.2/png/attr-qa-20.png';
import attrHa from '../../assets/attr-icons-v1.2/png/attr-ha-20.png';
import attrAp from '../../assets/attr-icons-v1.2/png/attr-ap-20.png';
import attrBd from '../../assets/attr-icons-v1.2/png/attr-bd-20.png';
import attrDd from '../../assets/attr-icons-v1.2/png/attr-dd-20.png';
import attrRd from '../../assets/attr-icons-v1.2/png/attr-rd-20.png';

const ICONS: Readonly<Record<CoreKey | SecKey, ImageSourcePropType>> = {
  str: attrStr,
  spd: attrSpd,
  agi: attrAgi,
  sta: attrSta,
  qa: attrQa,
  ha: attrHa,
  ap: attrAp,
  bd: attrBd,
  dd: attrDd,
  rd: attrRd,
};

export function attrIconSource(id: CoreKey | SecKey): ImageSourcePropType {
  return ICONS[id];
}

export const ATTR_ICON_SIZE_PT = 20;
