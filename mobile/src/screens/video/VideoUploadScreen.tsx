import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useThemeStore } from '../../store/theme';
import ScreenHeader from '../../components/ScreenHeader';

/**
 * Kept so old links still open. The previous version showed a fixed score that did not
 * come from the video.
 */
export default function VideoUploadScreen() {
  const navigation = useNavigation<any>();
  const { colors } = useThemeStore();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Form Analysis" onBackPress={() => navigation.goBack()} />
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Not available yet</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          We can’t score your form from a video yet. Scores shown here in the past did not come from
          your video, so please don’t rely on them. You can describe your lift in Form Feedback instead.
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.button, { backgroundColor: colors.primary }]}
          onPress={() => navigation.navigate('FormFeedback')}
        >
          <Text style={[styles.buttonText, { color: colors.textInverse }]}>Open Form Feedback</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { margin: 16, padding: 20, borderRadius: 14, borderWidth: 1 },
  title: { fontSize: 20, fontWeight: '800', marginBottom: 8 },
  body: { fontSize: 15, lineHeight: 22, marginBottom: 20 },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
