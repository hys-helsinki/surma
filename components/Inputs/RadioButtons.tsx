import {
  Box,
  FormControl,
  FormLabel,
  Radio,
  RadioProps,
  RadioGroup,
  RadioGroupProps,
  styled
} from "@mui/material";
import { useField } from "formik";
import { FormControlLabel } from "@mui/material";

const StyledRadio = styled((props: RadioProps) => <Radio {...props} />)({
  color: "white",
  "&.Mui-checked": {
    color: "#eb3131"
  }
});

const RadioButtonGroup = ({
  options,
  defaultValue,
  label,
  ...props
}: RadioGroupProps & {
  options: any[];
  defaultValue: string;
  label: string;
}) => {
  const [field, meta, helpers] = useField(props.name);

  return (
    <Box>
      <FormControl>
        <label style={{ color: "white" }}>{label}</label>
        <RadioGroup
          {...props}
          row
          defaultValue={defaultValue}
          name="radio-buttons-group"
          onChange={(_, checked) => helpers.setValue(checked)}
          onBlur={field.onBlur}
        >
          {options.map((option, i) => (
            <FormControlLabel
              key={i}
              value={option.value}
              control={<StyledRadio />}
              label={option.label}
            />
          ))}
        </RadioGroup>
      </FormControl>
    </Box>
  );
};

export default RadioButtonGroup;
