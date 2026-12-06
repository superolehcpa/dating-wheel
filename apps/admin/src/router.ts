import { createRouter, createWebHistory } from 'vue-router'
import DashboardPage from './pages/DashboardPage.vue'
import ProfilesPage from './pages/ProfilesPage.vue'
import ModerationPage from './pages/ModerationPage.vue'
import TagsPage from './pages/TagsPage.vue'
import MessagesPage from './pages/MessagesPage.vue'
import ExitSurveysPage from './pages/ExitSurveysPage.vue'
import StatisticsPage from './pages/StatisticsPage.vue'
import CreditsPage from './pages/CreditsPage.vue'
import UsersPage from './pages/UsersPage.vue'
import ModelsPage from './pages/ModelsPage.vue'
import AgenciesPage from './pages/AgenciesPage.vue'
import MailsAdminPage from './pages/MailsAdminPage.vue'
import BulkImportPage from './pages/BulkImportPage.vue'
import EarningsStatsPage from './pages/EarningsStatsPage.vue'
import BannersPage from './pages/BannersPage.vue'

export const router = createRouter({
  history: createWebHistory('/admin/'),
  routes: [
    { path: '/', name: 'dashboard', component: DashboardPage },
    { path: '/users', name: 'users', component: UsersPage },
    { path: '/models', name: 'models', component: ModelsPage },
    { path: '/agencies', name: 'agencies', component: AgenciesPage },
    { path: '/members', redirect: '/users' },
    { path: '/earnings', name: 'earnings', component: EarningsStatsPage },
    { path: '/import', name: 'import', component: BulkImportPage },
    { path: '/credits', name: 'credits', component: CreditsPage },
    { path: '/banners', name: 'banners', component: BannersPage },
    { path: '/mails', name: 'mails', component: MailsAdminPage },
    { path: '/profiles', name: 'profiles', component: ProfilesPage },
    { path: '/moderation', name: 'moderation', component: ModerationPage },
    { path: '/tags', name: 'tags', component: TagsPage },
    { path: '/messages', name: 'messages', component: MessagesPage },
    { path: '/exit-surveys', name: 'exit-surveys', component: ExitSurveysPage },
    { path: '/statistics', name: 'statistics', component: StatisticsPage },
  ],
})
