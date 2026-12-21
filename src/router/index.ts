import { clearLibrarySnapshot, takeLibraryScroll } from '@/views/Worship/songLibraryCache'
import { axios } from '@/axios'
import {
  createRouter,
  createWebHistory,
  type NavigationGuardNext,
  type RouteLocationNormalized,
} from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/unsubscribe',
      name: 'email-unsubscribe',
      component: () => import('@/views/EmailUnsubscribe.vue'),
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
    },
    {
      path: '/accept-invite',
      name: 'accept-invite',
      component: () => import('@/views/Access/AcceptInviteView.vue'),
    },
    {
      path: '/setup',
      name: 'setup',
      component: () => import('@/views/SetupChurchWizard.vue'),
    },
    {
      path: '/',
      component: () => import('@/layouts/AuthenticatedLayout.vue'),
      meta: {
        auth: true,
      },
      children: [
        {
          path: 'my-assignments',
          name: 'my-assignments',
          component: () => import('@/views/Ministries/MyAssignments.vue'),
        },
        {
          path: 'profile',
          name: 'my-profile',
          component: () => import('@/views/Access/MyProfileView.vue'),
        },
        {
          path: 'settings/integrations',
          name: 'integrations',
          component: () => import('@/views/IntegrationsView.vue'),
        },
        {
          path: "settings/integrations/slack", name: "slack-settings", component: () => import("@/views/SlackSettings.vue"),
        },
        {
          path: 'settings/notifications',
          name: 'notification-rules',
          component: () => import('@/views/NotificationRulesView.vue'),
        },
        {
          path: 'settings/church',
          name: 'church-settings',
          component: () => import('@/views/ChurchSettingsView.vue'),
        },
        {
          path: 'settings/venues',
          name: 'venue-settings',
          component: () => import('@/views/VenuesSettingsView.vue'),
        },
        {
          path: 'settings/menu',
          name: 'menu-order',
          component: () => import('@/views/Layout/MenuOrderView.vue'),
        },
        {
          path: 'settings/access',
          name: 'users-and-access',
          component: () => import('@/views/Access/UsersAndAccessView.vue'),
        },
        {
          path: '',
          name: 'dashboard',
          component: () => import('@/views/DashboardView.vue'),
          beforeEnter: checkIfChurchExists,
        },
        {
          path: 'people/settings',
          name: 'people-settings',
          component: () => import('@/views/EmptyView.vue'),
        },
        {
          path: 'people',
          name: 'people',
          component: () => import('@/views/People/PeopleListView.vue'),
        },
        {
          path: 'people/address-map',
          name: 'people-address-map',
          component: () => import('@/views/People/MemberMapsView.vue'),
        },
        {
          path: 'ministries/:ministryId(\\d+)/address-map/:groupId(\\d+)?',
          name: 'ministry-address-map',
          component: () => import('@/views/People/MemberMapsView.vue'),
        },
        {
          path: 'ministries/:ministryId(\\d+)/groups',
          name: 'ministry-groups',
          component: () => import('@/views/People/GroupListView.vue'),
        },
        {
          path: 'ministries/:ministryId(\\d+)/events',
          name: 'ministry-events',
          component: () => import('@/views/Ministries/MinistryEventsView.vue'),
        },
        {
          path: 'ministries/:ministryId(\\d+)/tasks',
          name: 'ministry-tasks',
          component: () => import('@/views/Ministries/MinistryTasksView.vue'),
        },
        {
          path: 'notifications/flow-step/:entryId', name: 'flow-notice', component: () => import('@/views/People/FlowNotice.vue'),
        },
        {
          path: 'notifications/activity/:receipt',
          name: 'activity-notification',
          component: () => import('@/views/ActivityNotificationView.vue'),
        },
        {
          path: 'people/my-tasks', redirect: { name: 'my-tasks' },
        },
        {
          path: 'my-tasks', name: 'my-tasks', component: () => import('@/views/People/PeopleFlows.vue'),
        },
        {
          path: 'people/flows/:flowId?', name: 'people-flows', component: () => import('@/views/People/PeopleFlows.vue'),
        },
        {
          path: 'settings/people-flows', name: 'flow-settings', component: () => import('@/views/People/PeopleFlows.vue'),
        },
        {
          path: 'people/:id',
          name: 'person',
          component: () => import('@/views/People/PersonView.vue'),
        },
        {
          path: 'households',
          name: 'households',
          component: () => import('@/views/People/HouseholdListView.vue'),
        },
        {
          path: 'groups',
          name: 'groups',
          component: () => import('@/views/People/GroupListView.vue'),
        },
        {
          path: 'groups/:id',
          name: 'group',
          component: () => import('@/views/People/GroupView.vue'),
        },
        {
          path: 'households/:id',
          name: 'household',
          component: () => import('@/views/People/HouseholdView.vue'),
        },
        {
          path: 'sermons',
          name: 'sermons',
          component: () => import('@/views/Sermons/SermonListView.vue'),
        },
        {
          path: 'sermons/new',
          name: 'sermon-new',
          component: () => import('@/views/Sermons/SermonDetailView.vue'),
        },
        {
          path: 'sermons/:id(\\d+)',
          name: 'sermon-detail',
          component: () => import('@/views/Sermons/SermonReadView.vue'),
        },
        {
          path: 'sermons/:id(\\d+)/edit',
          name: 'sermon-edit',
          component: () => import('@/views/Sermons/SermonDetailView.vue'),
        },
        {
          path: 'member-maps/:kind(groups|ministries)?/:id(\\d+)?',
          name: 'member-maps',
          component: () => import('@/views/People/MemberMapsView.vue'),
        },
        {
          path: 'ministries',
          name: 'ministries',
          component: () => import('@/views/Ministries/MinistryListView.vue'),
        },
        {
          path: 'ministries/:id/leadership',
          name: 'ministry-leadership',
          component: () => import('@/views/Ministries/LeadershipPanel.vue'),
          props: route => ({ ministryId: Number(route.params.id), standalone: true }),
        },
        {
          path: 'ministry-rosters',
          name: 'ministry-rosters',
          component: () => import('@/views/Ministries/MinistryRostersIndex.vue'),
        },
        {
          path: 'ministries/:id/roster',
          name: 'ministry-schedule',
          component: () => import('@/views/Ministries/MinistryScheduleView.vue'),
        },
        {
          path: 'ministries/:id',
          name: 'ministry',
          component: () => import('@/views/Ministries/MinistryView.vue'),
        },
        {
          path: 'events',
          name: 'events',
          component: () => import('@/views/Events/EventsCalendarView.vue'),
        },
        {
          path: 'attendance', name: 'attendance', component: () => import('@/views/Attendance.vue'),
        },
        {
          path: 'events/list',
          name: 'event-list',
          component: () => import('@/views/Events/EventListView.vue'),
        },
        {
          path: 'events/types',
          name: 'event-types',
          component: () => import('@/views/Events/EventTypesView.vue'),
        },
        {
          path: 'events/series/:seriesId/template',
          name: 'service-template',
          component: () => import('@/views/Events/ServicePlanView.vue'),
          props: { template: true },
        },
        {
          path: 'events/:seriesId/:date',
          name: 'event-occurrence',
          component: () => import('@/views/Events/EventOccurrenceView.vue'),
        },
        {
          path: 'services',
          name: 'services',
          component: () => import('@/views/Events/ServicesView.vue'),
        },
        {
          path: 'services/new',
          name: 'new-service-plan',
          component: () => import('@/views/Events/NewServicePlanView.vue'),
        },
        {
          path: 'services/bible-reading',
          name: 'bible-reading',
          component: () => import('@/views/Ministries/BibleReadingRosterView.vue'),
        },
        {
          path: 'services/service-leaders',
          name: 'service-leaders',
          component: () => import('@/views/Ministries/ServiceLeadersRedirect.vue'),
        },
        {
          path: 'services/templates',
          name: 'named-service-templates',
          component: () => import('@/views/Events/ServiceTemplatesView.vue'),
        },
        {
          path: 'services/templates/new',
          name: 'new-service-template',
          component: () => import('@/views/Events/ServicePlanView.vue'),
          props: { namedTemplate: true },
        },
        {
          path: 'services/templates/:templateId',
          name: 'named-service-template',
          component: () => import('@/views/Events/ServicePlanView.vue'),
          props: { namedTemplate: true },
        },
        {
          path: 'services/:seriesId/:date',
          name: 'service-plan',
          component: () => import('@/views/Events/ServicePlanView.vue'),
        },
        {
          path: 'worship',
          name: 'songs',
          component: () => import('@/views/Worship/SongListView.vue'),
        },
        {
          path: 'worship/ccli',
          name: 'ccli-report',
          component: () => import('@/views/Worship/CcliReportView.vue'),
        },
        {
          path: 'worship/booklets',
          name: 'song-booklet-builder',
          component: () => import('@/views/Worship/SongBookletBuilderView.vue'),
        },
        {
          path: 'worship/labels',
          name: 'song-label-results',
          component: () => import('@/views/Worship/SongLabelResultsView.vue'),
        },
        {
          path: 'worship/:id',
          name: 'song',
          component: () => import('@/views/Worship/SongView.vue'),
        },
        {
          path: 'giving',
          name: 'giving',
          component: () => import('@/views/EmptyView.vue'),
        },
        {
          path: 'website',
          name: 'website',
          component: () => import('@/website/WebsiteEditor.vue'),
        },
      ],
    },
  ],
  scrollBehavior(to, from, savedPosition) {
    if (to.name === 'songs' && from.name === 'song') {
      return takeLibraryScroll() ?? savedPosition ?? { top: 0 }
    }
    if (to.name === 'songs' && from.name === 'songs') return false
    if (to.name === from.name && (to.name === 'member-maps' ||
      (to.name === 'ministry-address-map' && to.params.ministryId === from.params.ministryId))) return false
    if (savedPosition) return savedPosition
    if (to.hash && to.name !== 'email-unsubscribe' && to.name !== 'accept-invite') {
      return { el: to.hash }
    }

    return { top: 0 }
  },
})

export default router

function checkIfChurchExists(
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  next: NavigationGuardNext,
) {
  axios
    .get('/church/identity')
    .then(() => {
      next()
    })
    .catch((err) => {
      if (err.response?.status === 404) next({ name: 'setup' })
      else next()
    })
}

const isSongLibraryRoute = (name: unknown) => name === 'songs' || name === 'song' || name === 'song-label-results'

router.afterEach((to, _from, failure) => {
  if (!failure && !isSongLibraryRoute(to.name)) clearLibrarySnapshot()
})

router.beforeEach((to, from, next) => {
  // The church was resolved on entry; avoid blocking drill-down and Back on a network round trip.
  if (to.name === 'email-unsubscribe' || to.name === 'login' || to.name === 'accept-invite' || (isSongLibraryRoute(to.name) && isSongLibraryRoute(from.name))) {
    next()
    return
  }
  axios
    .get('/church/identity')
    .then((response) => {
      document.title = 'Flocki - ' + response.data.name
      next()
    })
    .catch((error) => {
      console.error('Error fetching data:', error)
      next()
    })
})
