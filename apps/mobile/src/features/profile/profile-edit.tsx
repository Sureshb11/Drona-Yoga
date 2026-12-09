import {
  EXPERIENCE_LEVELS,
  type ExperienceLevel,
  type MeResponse,
  type UpdateMeRequest,
  updateMeRequestSchema,
} from "@repo/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";
import {
  AppText,
  Button,
  Checkbox,
  ErrorState,
  LoadingState,
  Notice,
  Screen,
  TextField,
} from "@/components/ui";
import { fieldErrors } from "@/features/auth/form";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

const LEVEL_LABEL: Record<ExperienceLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const orNull = (value: string) => (value.trim() ? value.trim() : null);

/** Only the fields that changed, so a save never overwrites what it didn't touch. */
export function profileChanges(
  me: MeResponse,
  form: {
    name: string;
    phone: string;
    city: string;
    bio: string;
    timeZone: string;
    experienceLevel?: ExperienceLevel;
    goals: string;
  },
): Partial<UpdateMeRequest> {
  const changes: Partial<UpdateMeRequest> = {};
  if (form.name.trim() !== me.user.name) changes.name = form.name.trim();
  if (orNull(form.phone) !== me.profile.phone) changes.phone = orNull(form.phone);
  if (orNull(form.city) !== me.profile.city) changes.city = orNull(form.city);
  if (orNull(form.bio) !== me.profile.bio) changes.bio = orNull(form.bio);
  if (form.timeZone !== me.profile.timeZone) changes.timeZone = form.timeZone;
  if (me.student) {
    if (form.experienceLevel && form.experienceLevel !== me.student.experienceLevel)
      changes.experienceLevel = form.experienceLevel;
    const goals = form.goals
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean);
    if (goals.join("\n") !== me.student.goals.join("\n")) changes.goals = goals;
  }
  return changes;
}

function Editor({ me }: { me: MeResponse }) {
  const { spacing } = useAppTheme();
  const [name, setName] = useState(me.user.name);
  const [phone, setPhone] = useState(me.profile.phone ?? "");
  const [city, setCity] = useState(me.profile.city ?? "");
  const [bio, setBio] = useState(me.profile.bio ?? "");
  const [timeZone, setTimeZone] = useState(me.profile.timeZone);
  const [experienceLevel, setExperienceLevel] = useState(me.student?.experienceLevel);
  const [goals, setGoals] = useState(me.student?.goals.join(", ") ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<{ title: string; description: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const device = deviceTimeZone();

  async function save() {
    setFailure(null);
    const changes = profileChanges(me, {
      name,
      phone,
      city,
      bio,
      timeZone,
      experienceLevel,
      goals,
    });
    if (Object.keys(changes).length === 0) {
      router.back();
      return;
    }
    const parsed = updateMeRequestSchema.safeParse(changes);
    setErrors(fieldErrors(parsed.error));
    if (!parsed.success) return;
    setBusy(true);
    try {
      await api.me.update(parsed.data);
      router.back();
    } catch (e) {
      setFailure(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TextField
        label="Full name"
        value={name}
        onChangeText={setName}
        error={errors.name}
        testID="profile-name"
      />
      <TextField
        label="Phone"
        hint="With country code, e.g. +919876543210"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        error={errors.phone}
        testID="profile-phone"
      />
      <TextField label="City" value={city} onChangeText={setCity} error={errors.city} />
      <View style={{ gap: spacing.xs }}>
        <AppText variant="label">Time zone</AppText>
        <AppText tone="muted">{timeZone}</AppText>
        {device && device !== timeZone ? (
          <Checkbox
            label={`Use this phone's time zone (${device})`}
            checked={false}
            onChange={() => setTimeZone(device)}
          />
        ) : null}
        {errors.timeZone ? (
          <AppText variant="caption" tone="danger">
            {errors.timeZone}
          </AppText>
        ) : null}
      </View>
      {me.student ? (
        <>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="label">Experience</AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              {EXPERIENCE_LEVELS.map((level) => (
                <Button
                  key={level}
                  label={LEVEL_LABEL[level]}
                  size="sm"
                  variant={experienceLevel === level ? "primary" : "outline"}
                  accessibilityState={{ selected: experienceLevel === level }}
                  onPress={() => setExperienceLevel(level)}
                />
              ))}
            </View>
          </View>
          <TextField
            label="Goals"
            hint="Separate with commas, e.g. flexibility, better sleep"
            value={goals}
            onChangeText={setGoals}
            error={errors.goals}
          />
        </>
      ) : null}
      <TextField
        label="About you"
        value={bio}
        onChangeText={setBio}
        multiline
        numberOfLines={4}
        style={{ minHeight: 96, textAlignVertical: "top" }}
        error={errors.bio}
      />
      {failure ? (
        <Notice tone="danger" title={failure.title} description={failure.description} />
      ) : null}
      <Button
        label="Save"
        size="lg"
        fullWidth
        loading={busy}
        onPress={save}
        testID="profile-save"
      />
    </Screen>
  );
}

export function ProfileEdit() {
  const { data: me, error, reload } = useApiQuery(useCallback(() => api.me.get(), []));
  if (error && !me)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!me) return <LoadingState label="Loading profile" />;
  return <Editor me={me} />;
}
