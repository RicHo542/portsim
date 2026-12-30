import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import type { AllocationInputMode } from "../allocation";

interface Props {
  value: AllocationInputMode;
  onChange: (next: AllocationInputMode) => void;
  ariaLabel: string;
}

export default function AllocationModeToggle({ value, onChange, ariaLabel }: Props) {
  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={value}
      onChange={(_, next: AllocationInputMode | null) => {
        if (next) onChange(next);
      }}
      aria-label={ariaLabel}
      sx={{
        bgcolor: "background.paper",
        "& .MuiToggleButton-root": {
          px: 1.4,
          py: 0.45,
          fontSize: "0.76rem",
          fontWeight: 650,
          textTransform: "none",
          whiteSpace: "nowrap",
        },
      }}
    >
      <ToggleButton value="weights" aria-label="Enter by weights">
        Weights
      </ToggleButton>
      <ToggleButton value="amounts" aria-label="Enter by amounts">
        Amounts
      </ToggleButton>
    </ToggleButtonGroup>
  );
}
