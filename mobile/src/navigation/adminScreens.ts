import type { ComponentType } from 'react';
import AdminHomeScreen from '../screens/admin/AdminHomeScreen';
import AdminSystemHealthScreen from '../screens/admin/AdminSystemHealthScreen';
import AdminExerciseApprovalScreen from '../screens/admin/AdminExerciseApprovalScreen';
import AdminExerciseEditorScreen from '../screens/admin/AdminExerciseEditorScreen';
import AdminActivityLogsScreen from '../screens/admin/AdminActivityLogsScreen';
import AdminAiLogsScreen from '../screens/admin/AdminAiLogsScreen';
import AdminAnalyticsScreen from '../screens/admin/AdminAnalyticsScreen';
import AdminAiMonitoringScreen from '../screens/admin/AdminAiMonitoringScreen';
import AdminMetricsScreen from '../screens/admin/AdminMetricsScreen';
import AdminSettingsScreen from '../screens/admin/AdminSettingsScreen';
import AdminUsersListScreen from '../screens/admin/AdminUsersListScreen';
import AdminUserDetailScreen from '../screens/admin/AdminUserDetailScreen';
import AdminSubscriptionsScreen from '../screens/admin/AdminSubscriptionsScreen';
import AdminEmailCampaignsScreen from '../screens/admin/AdminEmailCampaignsScreen';
import AdminCreateEmailCampaignScreen from '../screens/admin/AdminCreateEmailCampaignScreen';
import AdminAdminUsersScreen from '../screens/admin/AdminAdminUsersScreen';
import AdminAuditLogsScreen from '../screens/admin/AdminAuditLogsScreen';

/**
 * The admin screens of the phone app. Admin also works in the web app on a phone (UX-06), so
 * store builds leave these out (EXPO_PUBLIC_INCLUDE_ADMIN=0 in eas.json); development and preview
 * builds keep them. Every admin action is still checked on the server (MOB-03).
 */
export type AdminScreen = { name: string; component: ComponentType<any> };

export const ADMIN_SCREENS: AdminScreen[] = [
  { name: 'AdminHome', component: AdminHomeScreen },
  { name: 'AdminUsers', component: AdminUsersListScreen },
  { name: 'AdminUserDetail', component: AdminUserDetailScreen },
  { name: 'AdminSubscriptions', component: AdminSubscriptionsScreen },
  { name: 'AdminEmailCampaigns', component: AdminEmailCampaignsScreen },
  { name: 'AdminCreateEmailCampaign', component: AdminCreateEmailCampaignScreen },
  { name: 'AdminAdminUsers', component: AdminAdminUsersScreen },
  { name: 'AdminSystemHealth', component: AdminSystemHealthScreen },
  { name: 'AdminExerciseApproval', component: AdminExerciseApprovalScreen },
  { name: 'AdminExerciseEditor', component: AdminExerciseEditorScreen },
  { name: 'AdminActivityLogs', component: AdminActivityLogsScreen },
  { name: 'AdminAiLogs', component: AdminAiLogsScreen },
  { name: 'AdminAnalytics', component: AdminAnalyticsScreen },
  { name: 'AdminAiMonitoring', component: AdminAiMonitoringScreen },
  { name: 'AdminAuditLogs', component: AdminAuditLogsScreen },
  { name: 'AdminMetrics', component: AdminMetricsScreen },
  { name: 'AdminSettings', component: AdminSettingsScreen },
];
