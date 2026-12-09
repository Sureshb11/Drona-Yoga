import { act, screen, userEvent } from "@testing-library/react-native";
import { useState } from "react";
import { renderInApp } from "@/testing/render-in-app";
import { Chips, DateField, MoneyField, MultiSelectField, SelectField, TimeField } from "./form";
import { ReasonSheet } from "./reason-sheet";

const ROLES = [
  { value: "student", label: "Student" },
  { value: "instructor", label: "Instructor" },
] as const;

describe("form controls", () => {
  it("SelectField shows the choice and reports the new one", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    await renderInApp(
      <SelectField
        label="Role"
        value="student"
        options={ROLES}
        onChange={onChange}
        testID="role"
      />,
    );
    expect(screen.getByRole("button", { name: "Role, Student" })).toBeOnTheScreen();
    await user.press(screen.getByTestId("role"));
    await user.press(screen.getByTestId("role-instructor"));
    expect(onChange).toHaveBeenCalledWith("instructor");
  });

  it("MultiSelectField keeps locked values and toggles the rest", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [values, setValues] = useState<string[]>(["live.base"]);
      return (
        <MultiSelectField
          label="Entitlements"
          values={values}
          locked={["live.base"]}
          options={[
            { value: "live.base", label: "Live classes" },
            { value: "live.interactive", label: "Interactive" },
          ]}
          onChange={setValues}
          testID="ent"
        />
      );
    }
    await renderInApp(<Harness />);
    await user.press(screen.getByTestId("ent"));
    await user.press(screen.getByTestId("ent-live.base"));
    await user.press(screen.getByTestId("ent-live.interactive"));
    await user.press(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.getByRole("button", { name: "Entitlements, Live classes, Interactive" }),
    ).toBeOnTheScreen();
  });

  it("Chips in multiple mode add and remove values", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    await renderInApp(
      <Chips
        multiple
        value={[1]}
        options={[
          { value: 1, label: "Mon" },
          { value: 3, label: "Wed" },
        ]}
        onChange={onChange}
      />,
    );
    await user.press(screen.getByRole("checkbox", { name: "Wed" }));
    expect(onChange).toHaveBeenLastCalledWith([1, 3]);
    await user.press(screen.getByRole("checkbox", { name: "Mon" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("MoneyField stores paise and flags text that isn't an amount", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    await renderInApp(<MoneyField label="Price" paise={null} onChange={onChange} testID="price" />);
    await user.type(screen.getByTestId("price"), "3999.5");
    expect(onChange).toHaveBeenLastCalledWith(399950);
    await user.type(screen.getByTestId("price"), "x");
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByText("Enter an amount like 3999 or 3999.50")).toBeOnTheScreen();
  });

  it("DateField picks a day and refuses days before the minimum", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    await renderInApp(
      <DateField
        label="From"
        value="2026-12-09"
        min="2026-12-05"
        onChange={onChange}
        testID="from"
      />,
    );
    await user.press(screen.getByTestId("from"));
    expect(screen.getByTestId("from-2026-12-04")).toBeDisabled();
    await user.press(screen.getByTestId("from-2026-12-15"));
    expect(onChange).toHaveBeenCalledWith("2026-12-15");
  });

  it("TimeField builds a 24-hour time from hour and minute chips", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    await renderInApp(<TimeField label="Starts" value="06:00" onChange={onChange} testID="t" />);
    await user.press(screen.getByTestId("t"));
    await user.press(screen.getByTestId("t-hour-18"));
    expect(onChange).toHaveBeenLastCalledWith("18:00");
  });

  it("ReasonSheet needs a reason and shows the server's refusal", async () => {
    const user = userEvent.setup();
    const onConfirm = jest
      .fn()
      .mockRejectedValueOnce(new Error("nope"))
      .mockResolvedValueOnce(undefined);
    const onClose = jest.fn();
    await renderInApp(
      <ReasonSheet
        visible
        onClose={onClose}
        title="Suspend?"
        confirmLabel="Suspend"
        onConfirm={onConfirm}
        testID="r"
      />,
    );
    expect(screen.getByTestId("r-confirm")).toBeDisabled();
    await user.type(screen.getByTestId("r-reason"), "Left the studio");
    await user.press(screen.getByTestId("r-confirm"));
    expect(onConfirm).toHaveBeenCalledWith("Left the studio");
    expect(await screen.findByRole("alert")).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => user.press(screen.getByTestId("r-confirm")));
    expect(onClose).toHaveBeenCalled();
  });
});
