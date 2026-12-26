import { Control, Controller, FieldValues, Path } from 'react-hook-form'
import FormControl, { FormControlProps } from '@mui/material/FormControl'
import FormHelperText, {
  FormHelperTextProps,
} from '@mui/material/FormHelperText'
import InputLabel, { InputLabelProps } from '@mui/material/InputLabel'
import OutlinedInput, { OutlinedInputProps } from '@mui/material/OutlinedInput'
import toTitleCase from '@/utils/toTitleCase'

type InputFormControlProps<TFieldValues extends FieldValues, TContext> = {
  control: Control<TFieldValues, TContext>
  name: Path<TFieldValues>
  label?: string
  helperText?: string
  FormControlProps?: FormControlProps
  FormHelperTextProps?: FormHelperTextProps
  InputLabelProps?: InputLabelProps
  InputProps?: OutlinedInputProps
}

const InputFormControl = <TFieldValues extends FieldValues, TContext>({
  control,
  name,
  label = toTitleCase(name),
  helperText,
  FormControlProps,
  FormHelperTextProps,
  InputLabelProps,
  InputProps,
}: InputFormControlProps<TFieldValues, TContext>): React.JSX.Element => {
  const {
    slotProps: { input: inputSlotProps = {}, root: rootSlotProps = {} } = {},
  } = InputProps || {}

  return (
    <FormControl fullWidth {...FormControlProps}>
      <Controller
        control={control}
        name={name}
        render={({
          field: { name: inputName, value, onBlur, onChange, ref },
          fieldState: { error },
        }) => (
          <>
            <InputLabel
              htmlFor={`${name}-input`}
              id={`${name}-label`}
              {...InputLabelProps}
              error={!!error}
            >
              {label}
            </InputLabel>
            <OutlinedInput
              aria-describedby={
                error || helperText ? `${name}-help` : undefined
              }
              id={`${name}-input`}
              {...InputProps}
              error={!!error}
              label={label}
              name={inputName}
              inputRef={ref}
              value={value}
              onBlur={onBlur}
              onChange={onChange}
              slotProps={{
                root: rootSlotProps,
                input: {
                  'aria-invalid': !!error,
                  'aria-labelledby': `${name}-label`,
                  ...inputSlotProps,
                },
              }}
            />
            <FormHelperText
              id={`${name}-help`}
              {...FormHelperTextProps}
              error={!!error}
            >
              {error?.message || helperText || ' '}
            </FormHelperText>
          </>
        )}
      />
    </FormControl>
  )
}

export default InputFormControl
