import type { AxiosAdapter } from 'axios'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { axios } from '@/axios'
import { getHouseholdImageUrl } from '@/imageUtils'
import ImageCropperUploader from './ImageCropperUploader.vue'

vi.mock('axios', async (load) => {
  const actual = await load<typeof import('axios')>()
  return { ...actual, default: actual.default.create() }
})

vi.mock('vue-cropperjs', () => ({
  default: defineComponent({
    props: ['src'],
    methods: {
      getCroppedCanvas: () => ({ toDataURL: () => 'data:image/jpeg;base64,YWJj' }),
    },
    render() { return h('img', { src: this.src }) },
  }),
}))

const apiAdapter = axios.defaults.adapter
const createObjectURL = vi.fn(() => 'blob:test-photo')
const revokeObjectURL = vi.fn()

beforeEach(() => {
  createObjectURL.mockClear()
  revokeObjectURL.mockClear()
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = createObjectURL
    static revokeObjectURL = revokeObjectURL
  })
})

afterEach(() => {
  axios.defaults.adapter = apiAdapter
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function render(initialImageUrl = '') {
  return mount(ImageCropperUploader, {
    props: { initialImageUrl, uploadEndpoint: '/people/profile_image?id=42' },
    global: { provide: { axios } },
  })
}

it('opens a protected household photo through one /api prefix and uploads its cropped JPEG', async () => {
  const original = new Blob(['household photo'], { type: 'image/jpeg' })
  const requests: string[] = []
  axios.defaults.adapter = (async config => {
    const url = axios.getUri(config)
    requests.push(url)
    if (config.method === 'get') {
      expect(url).toBe('/api/images/17')
      expect(config.responseType).toBe('blob')
      return { config, data: original, headers: {}, status: 200, statusText: 'OK' }
    }
    expect(config.method).toBe('put')
    expect(config.data).toBeInstanceOf(FormData)
    const file = config.data.get('file') as File
    expect(file.name).toBe('image.jpg')
    expect(file.type).toBe('image/jpeg')
    expect(file.size).toBe(3)
    return { config, data: {}, headers: {}, status: 200, statusText: 'OK' }
  }) satisfies AxiosAdapter

  const view = render(getHouseholdImageUrl({ householdImage: { id: 17 } }))
  await flushPromises()
  expect(createObjectURL).toHaveBeenCalledWith(original)
  expect(view.get('img').attributes('src')).toBe('blob:test-photo')
  await view.get('button[ref="cropButton"], button.bg-blue-500').trigger('click')
  await flushPromises()
  expect(requests).toEqual(['/api/images/17', '/api/people/profile_image?id=42'])
  expect(view.emitted('imageCropperUploadedSuccess')).toHaveLength(1)
  expect(view.emitted('imageCropperUploadFailed')).toBeUndefined()
  view.unmount()
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-photo')
})

it('distinguishes a failure to load the household photo from an upload failure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  axios.defaults.adapter = async () => { throw new Error('photo unavailable') }
  const view = render('/api/images/17')
  await flushPromises()
  expect(view.emitted('imageCropperUploadFailed')).toEqual([['load']])
  expect(view.emitted('imageCropperUploadedSuccess')).toBeUndefined()
  expect(createObjectURL).not.toHaveBeenCalled()
  view.unmount()
})

it('continues to support selecting a local image without fetching a household photo', async () => {
  const adapter = vi.fn<AxiosAdapter>(async config => ({
    config, data: {}, headers: {}, status: 200, statusText: 'OK',
  }))
  axios.defaults.adapter = adapter
  const view = render()
  const input = view.get('input[type="file"]')
  const file = new File(['local photo'], 'local.png', { type: 'image/png' })
  Object.defineProperty(input.element, 'files', { value: [file] })
  await input.trigger('change')
  expect(createObjectURL).toHaveBeenCalledWith(file)
  expect(adapter).not.toHaveBeenCalled()
  await view.get('button.bg-blue-500').trigger('click')
  await flushPromises()
  expect(adapter).toHaveBeenCalledTimes(1)
  expect(adapter.mock.calls[0]?.[0].method).toBe('put')
  expect(view.emitted('imageCropperUploadedSuccess')).toHaveLength(1)
  view.unmount()
})
