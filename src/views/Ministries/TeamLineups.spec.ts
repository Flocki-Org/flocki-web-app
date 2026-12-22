import { mount, flushPromises } from '@vue/test-utils'
import { it, expect, vi } from 'vitest'
import TeamLineups from './TeamLineups.vue'
import { axios } from '@/axios'

vi.mock('@/axios', () => ({
  axios: { put: vi.fn(), get: vi.fn().mockResolvedValue({ data: { busy: [], absent: [] } }) },
}))

it('reviews a cross-team replacement and keeps the accepted guitarist', async () => {
  const seats = [
    { position: 'Piano', personId: 1 },
    { position: 'Guitar', personId: 2 },
  ]
  const view = mount(TeamLineups, {
    props: {
      ministry: '7',
      roster: {
        ministryType: 'worship',
        ministryName: 'Music',
        canEdit: true,
        slots: [],
        people: ['Sarah', 'Peter', 'James'].map((name, i) => ({ id: i + 1, name })),
        teams: [
          { id: 1, name: 'Team A', members: [1, 2] },
          { id: 2, name: 'Team B', members: [3] },
        ],
        settings: {
          revision: 1,
          templates: [{ team: 1, seats }],
          duties: [],
          positions: [
            { name: 'Piano', people: [1, 3] },
            { name: 'Guitar', people: [2] },
          ],
        },
        services: [
          {
            seriesId: 8,
            originalDate: '2027-01-10',
            date: '2027-01-10',
            time: null,
            title: 'Sunday',
            status: 'scheduled',
          },
        ],
        lineups: [
          {
            id: 9,
            series: 8,
            day: '2027-01-10',
            revision: 4,
            team: 1,
            liveTeam: 1,
            draft: false,
            seats,
            live: [
              { ...seats[0], assignment: 10, response: 'declined' },
              { ...seats[1], assignment: 11, response: 'accepted' },
            ],
          },
        ],
      },
    },
  })
  const click = (text: string) =>
    view
      .findAll('button')
      .find((b) => b.text() === text)!
      .trigger('click')
  await click('Find replacement')
  expect(view.text()).toContain('James · Team B')
  await view.get('select[aria-label="Piano"]').setValue('3')
  await click('Review changes')
  expect(view.text()).toContain('Invite James')
  expect(view.text()).toContain('1 unchanged')
  expect(axios.put).not.toHaveBeenCalled()
  vi.mocked(axios.put).mockResolvedValue({ data: { id: 9 } })
  await click('Publish line-up')
  await flushPromises()
  expect(axios.put).toHaveBeenCalledWith(
    '/ministry-rosters/7/lineups/8/2027-01-10',
    expect.objectContaining({
      team: 1,
      revision: 4,
      publish: true,
      seats: [{ position: 'Piano', personId: 3 }, seats[1]],
    }),
  )
})
