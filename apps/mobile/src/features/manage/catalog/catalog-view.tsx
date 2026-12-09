import { router } from "expo-router";
import { useCallback } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Button, ErrorState, ListGroup, ListRow, LoadingState } from "@/components/ui";
import { useOnRefocus } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

/** The plans and add-ons students can hold, including ones taken off sale. */
export function CatalogView() {
  const { colors, spacing } = useAppTheme();
  const load = useCallback(async () => {
    const [plans, addons] = await Promise.all([
      api.adminBilling.plans(),
      api.adminBilling.addons(),
    ]);
    return { plans, addons };
  }, []);
  const { data, error, reload, refresh, refreshing } = useApiQuery(load);
  useOnRefocus(reload);
  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading plans" />;
  return (
    <ScrollView
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.xl }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryStrong}
        />
      }
    >
      <ListGroup title="Plans">
        {data.plans.map((p) => (
          <ListRow
            key={p.id}
            icon={p.active ? "pricetag-outline" : "eye-off-outline"}
            label={p.name}
            value={`${formatMoney(p.pricePaise)} · ${p.durationMonths} mo${p.active ? "" : " · off sale"}`}
            onPress={() =>
              router.push({ pathname: "/manage/catalog/plan", params: { planId: p.id } })
            }
            testID={`catalog-plan-${p.code}`}
          />
        ))}
        <ListRow
          icon="add-circle-outline"
          label="New plan"
          onPress={() => router.push("/manage/catalog/plan")}
          testID="catalog-new-plan"
        />
      </ListGroup>
      <ListGroup title="Add-ons">
        {data.addons.map((a) => (
          <ListRow
            key={a.id}
            icon={a.active ? "sparkles-outline" : "eye-off-outline"}
            label={a.name}
            value={`${formatMoney(a.monthlyPricePaise)}/mo${a.active ? "" : " · off sale"}`}
            onPress={() =>
              router.push({ pathname: "/manage/catalog/addon", params: { addonId: a.id } })
            }
            testID={`catalog-addon-${a.code}`}
          />
        ))}
        <ListRow
          icon="add-circle-outline"
          label="New add-on"
          onPress={() => router.push("/manage/catalog/addon")}
          testID="catalog-new-addon"
        />
      </ListGroup>
      <View>
        <Button
          label="Give a membership"
          variant="ghost"
          onPress={() => router.push("/manage/memberships/grant")}
        />
      </View>
    </ScrollView>
  );
}
