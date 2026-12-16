import { ref } from 'vue'
import { getFullImageUrl } from '@/imageUtils'

export const churchLogo = ref(getFullImageUrl('/church/logo'))

export function refreshChurchLogo(id: number) {
  churchLogo.value = getFullImageUrl('/church/logo?image=' + id)
}
