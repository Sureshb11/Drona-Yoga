import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, Switch, TextInput, View } from "react-native";
import { formatIsoDate, type IsoDate, monthGrid, parseIsoDate, toIsoDate } from "@/lib/calendar";
import { formatClock, parseRupees, rupeesInput } from "@/lib/format";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";
import { Button } from "./button";
import { Sheet } from "./sheet";
import { AppText } from "./text";
import { TextField } from "./text-field";

export interface Option<T extends string | number> {
  value: T;
  label: string;
  description?: string;
}

/** Label above, hint or error below: the frame every form control shares with TextField. */
function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const { spacing } = useAppTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="label" style={{ fontSize: 14 }}>
        {label}
      </AppText>
      {children}
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/** A field-shaped button that opens a sheet: shows the value, or a muted placeholder. */
function FieldButton({
  label,
  text,
  placeholder,
  icon,
  error,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  text: string | null;
  placeholder: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  error?: string;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors, shape, spacing } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${text ?? placeholder}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        minHeight: 54,
        paddingHorizontal: spacing.md,
        borderRadius: shape.control,
        borderWidth: error ? 2 : 1,
        borderColor: error ? colors.destructive : colors.input,
        backgroundColor: pressed ? colors.muted : colors.card,
        opacity: disabled ? 0.6 : 1,
      })}
    >
      <AppText
        style={{ flex: 1, color: text ? colors.foreground : colors.mutedForeground }}
        numberOfLines={1}
      >
        {text ?? placeholder}
      </AppText>
      <Ionicons name={icon} size={20} color={colors.mutedForeground} />
    </Pressable>
  );
}

/** One row of a choice list in a sheet, with a check (single) or a box (multiple). */
function OptionRow({
  label,
  description,
  selected,
  multiple,
  onPress,
  testID,
}: {
  label: string;
  description?: string;
  selected: boolean;
  multiple: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors, shape, spacing } = useAppTheme();
  return (
    <Pressable
      accessibilityRole={multiple ? "checkbox" : "radio"}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        minHeight: 52,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        borderRadius: shape.control,
        backgroundColor: pressed ? colors.muted : selected ? colors.accent : "transparent",
      })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">{label}</AppText>
        {description ? (
          <AppText variant="caption" tone="muted">
            {description}
          </AppText>
        ) : null}
      </View>
      {multiple ? (
        <Ionicons
          name={selected ? "checkbox" : "square-outline"}
          size={22}
          color={selected ? colors.primaryStrong : colors.mutedForeground}
        />
      ) : selected ? (
        <Ionicons name="checkmark" size={22} color={colors.primaryStrong} />
      ) : null}
    </Pressable>
  );
}

/** Pick one option from a bottom sheet. */
export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = "Choose",
  hint,
  error,
  disabled,
  testID,
}: {
  label: string;
  value: T | null;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  testID?: string;
}) {
  const { spacing } = useAppTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <Field label={label} hint={hint} error={error}>
      <FieldButton
        label={label}
        text={current?.label ?? null}
        placeholder={placeholder}
        icon="chevron-down"
        error={error}
        disabled={disabled}
        onPress={() => setOpen(true)}
        testID={testID}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: spacing.xs }}>
          {options.map((o) => (
            <OptionRow
              key={String(o.value)}
              label={o.label}
              description={o.description}
              selected={o.value === value}
              multiple={false}
              testID={testID ? `${testID}-${String(o.value)}` : undefined}
              onPress={() => {
                haptics.select();
                onChange(o.value);
                setOpen(false);
              }}
            />
          ))}
        </ScrollView>
      </Sheet>
    </Field>
  );
}

/** Pick any number of options from a bottom sheet; `locked` values stay ticked. */
export function MultiSelectField<T extends string | number>({
  label,
  values,
  options,
  onChange,
  locked = [],
  placeholder = "None",
  hint,
  error,
  testID,
}: {
  label: string;
  values: readonly T[];
  options: readonly Option<T>[];
  onChange: (values: T[]) => void;
  locked?: readonly T[];
  placeholder?: string;
  hint?: string;
  error?: string;
  testID?: string;
}) {
  const { spacing } = useAppTheme();
  const [open, setOpen] = useState(false);
  const chosen = options.filter((o) => values.includes(o.value));
  return (
    <Field label={label} hint={hint} error={error}>
      <FieldButton
        label={label}
        text={chosen.length ? chosen.map((o) => o.label).join(", ") : null}
        placeholder={placeholder}
        icon="chevron-down"
        error={error}
        onPress={() => setOpen(true)}
        testID={testID}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: spacing.xs }}>
          {options.map((o) => {
            const selected = values.includes(o.value);
            const isLocked = locked.includes(o.value);
            return (
              <OptionRow
                key={String(o.value)}
                label={o.label}
                description={isLocked ? "Always included" : o.description}
                selected={selected || isLocked}
                multiple
                testID={testID ? `${testID}-${String(o.value)}` : undefined}
                onPress={() => {
                  if (isLocked) return;
                  haptics.select();
                  onChange(selected ? values.filter((v) => v !== o.value) : [...values, o.value]);
                }}
              />
            );
          })}
        </ScrollView>
        <Button label="Done" fullWidth onPress={() => setOpen(false)} />
      </Sheet>
    </Field>
  );
}

/** Small pill choices in a wrapping row: a filter, or weekdays when `multiple`. */
export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  multiple = false,
  label,
  testID,
}: {
  options: readonly Option<T>[];
  value: T | readonly T[] | null;
  onChange: (value: T[] | T) => void;
  multiple?: boolean;
  label?: string;
  testID?: string;
}) {
  const { colors, shape, spacing } = useAppTheme();
  const selected = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  const row = (
    <View
      accessibilityRole={multiple ? undefined : "radiogroup"}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}
    >
      {options.map((o) => {
        const on = selected(o.value);
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole={multiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            testID={testID ? `${testID}-${String(o.value)}` : undefined}
            onPress={() => {
              haptics.select();
              if (!multiple) return onChange(o.value);
              const list = Array.isArray(value) ? (value as readonly T[]) : [];
              onChange(on ? list.filter((v) => v !== o.value) : [...list, o.value]);
            }}
            style={({ pressed }) => ({
              minHeight: 38,
              paddingHorizontal: spacing.md,
              justifyContent: "center",
              borderRadius: shape.pill,
              borderWidth: 1,
              borderColor: on ? colors.foreground : colors.border,
              backgroundColor: on ? colors.foreground : pressed ? colors.muted : colors.card,
            })}
          >
            <AppText
              variant="caption"
              style={{ fontWeight: "700", color: on ? colors.background : colors.foreground }}
            >
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
  return label ? <Field label={label}>{row}</Field> : row;
}

/** A labelled on/off switch with an optional line of explanation. */
export function SwitchRow({
  label,
  description,
  value,
  onChange,
  disabled,
  testID,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors, spacing } = useAppTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">{label}</AppText>
        {description ? (
          <AppText variant="caption" tone="muted">
            {description}
          </AppText>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: colors.border }}
        thumbColor={colors.card}
        testID={testID}
      />
    </View>
  );
}

/** A rounded search box with a clear button. Debounce the value with useDebounced. */
export function SearchField({
  value,
  onChange,
  placeholder = "Search",
  testID,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  testID?: string;
}) {
  const { colors, shape, spacing } = useAppTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        minHeight: 46,
        paddingHorizontal: spacing.md,
        borderRadius: shape.pill,
        backgroundColor: colors.muted,
      }}
    >
      <Ionicons name="search" size={18} color={colors.mutedForeground} />
      <TextInput
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        testID={testID}
        style={{ flex: 1, color: colors.foreground, fontSize: 16, paddingVertical: 0 }}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={10}
          onPress={() => onChange("")}
        >
          <Ionicons name="close-circle" size={18} color={colors.mutedForeground} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A rupee amount typed by an admin, kept as integer paise (null while it isn't valid). */
export function MoneyField({
  label,
  paise,
  onChange,
  hint,
  error,
  testID,
}: {
  label: string;
  paise: number | null;
  onChange: (paise: number | null) => void;
  hint?: string;
  error?: string;
  testID?: string;
}) {
  const [text, setText] = useState(paise === null ? "" : rupeesInput(paise));
  const invalid = text.trim() !== "" && parseRupees(text) === null;
  return (
    <TextField
      label={label}
      value={text}
      onChangeText={(next) => {
        setText(next);
        onChange(parseRupees(next));
      }}
      keyboardType="decimal-pad"
      icon="cash-outline"
      placeholder="0"
      hint={hint ?? "In rupees, GST included"}
      error={error ?? (invalid ? "Enter an amount like 3999 or 3999.50" : undefined)}
      testID={testID}
    />
  );
}

const WEEK_HEAD = ["M", "T", "W", "T", "F", "S", "S"];

/** A calendar date ("YYYY-MM-DD") chosen on a month grid in a sheet. */
export function DateField({
  label,
  value,
  onChange,
  min,
  clearable = false,
  placeholder = "Choose a date",
  hint,
  error,
  testID,
}: {
  label: string;
  value: IsoDate | null;
  onChange: (value: IsoDate | null) => void;
  min?: IsoDate;
  clearable?: boolean;
  placeholder?: string;
  hint?: string;
  error?: string;
  testID?: string;
}) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const start = parseIsoDate(value ?? min ?? toIsoDate(new Date()));
  const [view, setView] = useState({ year: start.year, month: start.month });
  const today = toIsoDate(new Date());
  const title = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(
    new Date(view.year, view.month, 1),
  );
  const shift = (by: number) => {
    const d = new Date(view.year, view.month + by, 1);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  };
  return (
    <Field label={label} hint={hint} error={error}>
      <FieldButton
        label={label}
        text={value ? formatIsoDate(value) : null}
        placeholder={placeholder}
        icon="calendar-outline"
        error={error}
        onPress={() => setOpen(true)}
        testID={testID}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            hitSlop={10}
            onPress={() => shift(-1)}
          >
            <Ionicons name="chevron-back" size={22} color={colors.foreground} />
          </Pressable>
          <AppText variant="bodyStrong" style={{ flex: 1, textAlign: "center" }}>
            {title}
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            hitSlop={10}
            onPress={() => shift(1)}
          >
            <Ionicons name="chevron-forward" size={22} color={colors.foreground} />
          </Pressable>
        </View>
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: "row" }}>
            {WEEK_HEAD.map((d, i) => (
              <AppText
                key={i}
                variant="caption"
                tone="muted"
                style={{ flex: 1, textAlign: "center" }}
              >
                {d}
              </AppText>
            ))}
          </View>
          {monthGrid(view.year, view.month).map((week, w) => (
            <View key={w} style={{ flexDirection: "row" }}>
              {week.map((day, i) => {
                if (!day) return <View key={i} style={{ flex: 1, height: 42 }} />;
                const disabled = !!min && day < min;
                const on = day === value;
                return (
                  <Pressable
                    key={day}
                    accessibilityRole="button"
                    accessibilityLabel={formatIsoDate(day)}
                    accessibilityState={{ selected: on, disabled }}
                    disabled={disabled}
                    testID={testID ? `${testID}-${day}` : undefined}
                    onPress={() => {
                      haptics.select();
                      onChange(day);
                      setOpen(false);
                    }}
                    style={{ flex: 1, height: 42, alignItems: "center", justifyContent: "center" }}
                  >
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 19,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: on ? colors.foreground : "transparent",
                        borderWidth: day === today && !on ? 1 : 0,
                        borderColor: colors.foreground,
                      }}
                    >
                      <AppText
                        style={{
                          color: on
                            ? colors.background
                            : disabled
                              ? colors.mutedForeground
                              : colors.foreground,
                          fontWeight: on ? "700" : "400",
                        }}
                      >
                        {parseIsoDate(day).day}
                      </AppText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        {clearable && value ? (
          <Button
            label="No date"
            variant="ghost"
            onPress={() => {
              onChange(null);
              setOpen(false);
            }}
          />
        ) : null}
      </Sheet>
    </Field>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad2 = (n: number) => String(n).padStart(2, "0");

/** A time of day ("HH:MM", 24-hour) chosen from hour and 5-minute chips. */
export function TimeField({
  label,
  value,
  onChange,
  hint,
  error,
  testID,
}: {
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  testID?: string;
}) {
  const { spacing } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [h = 6, m = 0] = (value ?? "06:00").split(":").map(Number);
  const set = (hour: number, minute: number) => onChange(`${pad2(hour)}:${pad2(minute)}`);
  return (
    <Field label={label} hint={hint} error={error}>
      <FieldButton
        label={label}
        text={value ? formatClock(value) : null}
        placeholder="Choose a time"
        icon="time-outline"
        error={error}
        onPress={() => setOpen(true)}
        testID={testID}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <AppText variant="eyebrow" tone="muted">
          Hour
        </AppText>
        <Chips
          options={HOURS.map((x) => ({
            value: x,
            label: formatClock(`${pad2(x)}:00`).replace(":00", ""),
          }))}
          value={h}
          onChange={(x) => set(x as number, m)}
          testID={testID ? `${testID}-hour` : undefined}
        />
        <AppText variant="eyebrow" tone="muted" style={{ marginTop: spacing.sm }}>
          Minute
        </AppText>
        <Chips
          options={MINUTES.map((x) => ({ value: x, label: `:${pad2(x)}` }))}
          value={m}
          onChange={(x) => set(h, x as number)}
          testID={testID ? `${testID}-minute` : undefined}
        />
        <Button
          label={`Done · ${formatClock(`${pad2(h)}:${pad2(m)}`)}`}
          fullWidth
          onPress={() => {
            set(h, m);
            setOpen(false);
          }}
          testID={testID ? `${testID}-done` : undefined}
        />
      </Sheet>
    </Field>
  );
}
