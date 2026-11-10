import Select, { type Props as SelectProps, type StylesConfig } from "react-select"

export interface SelectOption {
  value: string
  label: string
  [key: string]: any
}

export const customSelectStyles: StylesConfig<any, false> = {
  control: (base, state) => ({
    ...base,
    backgroundColor: "#ffffff",
    borderColor: state.isFocused ? "var(--brand, #ee703d)" : "#e3e6eb",
    borderRadius: "7px",
    minHeight: "38px",
    fontSize: "12px",
    fontFamily: "'DM Sans', sans-serif",
    boxShadow: state.isFocused ? "0 0 0 3px rgba(246, 170, 123, 0.35)" : "none",
    transition: "border-color 0.15s, box-shadow 0.15s",
    "&:hover": {
      borderColor: state.isFocused ? "var(--brand, #ee703d)" : "#cfd5dc",
    },
  }),
  valueContainer: (base) => ({
    ...base,
    padding: "2px 10px",
  }),
  input: (base) => ({
    ...base,
    margin: 0,
    padding: 0,
    color: "#505560",
    fontSize: "12px",
  }),
  singleValue: (base) => ({
    ...base,
    color: "#505560",
    fontSize: "12px",
    fontWeight: "500",
  }),
  placeholder: (base) => ({
    ...base,
    color: "#a0a4ac",
    fontSize: "12px",
  }),
  indicatorSeparator: () => ({
    display: "none",
  }),
  dropdownIndicator: (base, state) => ({
    ...base,
    color: state.isFocused ? "var(--brand, #ee703d)" : "#8b929c",
    padding: "6px 8px",
    "&:hover": {
      color: "var(--brand, #ee703d)",
    },
  }),
  clearIndicator: (base) => ({
    ...base,
    color: "#8b929c",
    padding: "6px 6px",
    "&:hover": {
      color: "#db6e6e",
    },
  }),
  menu: (base) => ({
    ...base,
    borderRadius: "8px",
    border: "1px solid var(--border, #e9ebee)",
    boxShadow: "0 10px 25px rgba(20, 42, 60, 0.12)",
    fontSize: "12px",
    fontFamily: "'DM Sans', sans-serif",
    zIndex: 99,
    overflow: "hidden",
  }),
  menuList: (base) => ({
    ...base,
    padding: "4px",
  }),
  option: (base, state) => ({
    ...base,
    borderRadius: "5px",
    padding: "8px 12px",
    fontSize: "12px",
    cursor: "pointer",
    backgroundColor: state.isSelected
      ? "var(--brand, #ee703d)"
      : state.isFocused
        ? "var(--orange-bg, #fff2e9)"
        : "transparent",
    color: state.isSelected
      ? "#ffffff"
      : state.isFocused
        ? "var(--brand, #ee703d)"
        : "#505560",
    fontWeight: state.isSelected ? "600" : "400",
    "&:active": {
      backgroundColor: "var(--brand, #ee703d)",
      color: "#ffffff",
    },
  }),
}

export function AppSelect<Option = SelectOption, IsMulti extends boolean = false>(
  props: SelectProps<Option, IsMulti>
) {
  return (
    <Select
      styles={customSelectStyles}
      {...props}
    />
  )
}

export default AppSelect
