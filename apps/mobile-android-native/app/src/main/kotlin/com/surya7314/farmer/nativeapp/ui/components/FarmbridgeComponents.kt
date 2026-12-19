package com.surya7314.farmer.nativeapp.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space

@Composable
fun FarmbridgeCard(
  modifier: Modifier = Modifier,
  contentPadding: Dp = Space.Four,
  verticalSpacing: Dp = Space.Four,
  content: @Composable ColumnScope.() -> Unit,
) {
  val colors = FarmbridgeThemeTokens.colors
  Surface(
    modifier = modifier.fillMaxWidth(),
    shape = RoundedCornerShape(Radius.Card),
    color = colors.backgroundElement,
    border = BorderStroke(Space.Hairline, colors.border),
  ) {
    Column(
      modifier = Modifier.padding(contentPadding),
      verticalArrangement = Arrangement.spacedBy(verticalSpacing),
      content = content,
    )
  }
}

@Composable
fun FarmbridgeButton(
  label: String,
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
  outline: Boolean = false,
  enabled: Boolean = true,
  loading: Boolean = false,
) {
  val colors = FarmbridgeThemeTokens.colors
  val shape = RoundedCornerShape(Radius.Control)
  val isClickable = enabled && !loading

  if (outline) {
    OutlinedButton(
      onClick = onClick,
      enabled = isClickable,
      shape = shape,
      border = BorderStroke(1.dp, if (isClickable) colors.border else colors.border.copy(alpha = 0.5f)),
      colors = ButtonDefaults.outlinedButtonColors(
        contentColor = colors.text,
        disabledContentColor = colors.textSecondary,
      ),
      contentPadding = PaddingValues(horizontal = Space.Four, vertical = Space.Three),
      modifier = modifier
        .fillMaxWidth()
        .heightIn(min = 52.dp),
    ) {
      if (loading) {
        CircularProgressIndicator(
          modifier = Modifier.size(18.dp),
          strokeWidth = 2.dp,
          color = colors.accent,
        )
      } else {
        Text(
          text = label,
          style = FarmbridgeTextStyles.Body.copy(fontWeight = FontWeight.SemiBold),
        )
      }
    }
  } else {
    Button(
      onClick = onClick,
      enabled = isClickable,
      shape = shape,
      colors = ButtonDefaults.buttonColors(
        containerColor = colors.accent,
        contentColor = colors.accentText,
        disabledContainerColor = colors.accent.copy(alpha = 0.42f),
        disabledContentColor = colors.accentText.copy(alpha = 0.85f),
      ),
      contentPadding = PaddingValues(horizontal = Space.Four, vertical = Space.Three),
      modifier = modifier
        .fillMaxWidth()
        .heightIn(min = 52.dp),
    ) {
      if (loading) {
        CircularProgressIndicator(
          modifier = Modifier.size(18.dp),
          strokeWidth = 2.dp,
          color = colors.accentText,
        )
      } else {
        Text(
          text = label,
          style = FarmbridgeTextStyles.Body.copy(fontWeight = FontWeight.SemiBold),
        )
      }
    }
  }
}

data class SegmentOption<T>(
  val value: T,
  val label: String,
)

@Composable
fun <T> FarmbridgeSegmentedToggle(
  options: List<SegmentOption<T>>,
  selectedValue: T,
  onSelect: (T) -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  Row(
    modifier = modifier
      .clip(RoundedCornerShape(Radius.Control))
      .background(colors.backgroundSubtle)
      .border(Space.Hairline, colors.border, RoundedCornerShape(Radius.Control))
      .padding(3.dp),
    horizontalArrangement = Arrangement.spacedBy(2.dp),
  ) {
    options.forEach { option ->
      val isSelected = option.value == selectedValue
      Box(
        modifier = Modifier
          .clip(RoundedCornerShape(Radius.Control - 2.dp))
          .background(if (isSelected) colors.backgroundElement else colors.backgroundSubtle)
          .then(
            if (isSelected) {
              Modifier.border(Space.Hairline, colors.border, RoundedCornerShape(Radius.Control - 2.dp))
            } else {
              Modifier
            },
          )
          .clickable(
            role = Role.RadioButton,
            onClick = { onSelect(option.value) },
          )
          .semantics { selected = isSelected }
          .padding(horizontal = Space.Three, vertical = 6.dp),
        contentAlignment = Alignment.Center,
      ) {
        Text(
          text = option.label,
          style = FarmbridgeTextStyles.SmallBold,
          color = if (isSelected) colors.text else colors.textSecondary,
        )
      }
    }
  }
}

@Composable
fun FieldErrorText(
  message: String?,
  modifier: Modifier = Modifier,
) {
  if (message.isNullOrBlank()) return
  val colors = FarmbridgeThemeTokens.colors
  Text(
    text = message,
    style = FarmbridgeTextStyles.BodySmall.copy(fontWeight = FontWeight.Medium),
    color = colors.danger,
    modifier = modifier,
  )
}

@Composable
fun FormErrorBanner(
  message: String?,
  modifier: Modifier = Modifier,
) {
  if (message.isNullOrBlank()) return
  val colors = FarmbridgeThemeTokens.colors
  Surface(
    modifier = modifier.fillMaxWidth(),
    shape = RoundedCornerShape(Radius.Control),
    color = colors.dangerSoft,
    border = BorderStroke(Space.Hairline, colors.danger.copy(alpha = 0.4f)),
  ) {
    Text(
      text = message,
      style = FarmbridgeTextStyles.BodySmall.copy(fontWeight = FontWeight.Medium),
      color = colors.danger,
      modifier = Modifier.padding(horizontal = Space.Three, vertical = Space.Three),
    )
  }
}

@Composable
fun FarmbridgeInputField(
  label: String,
  value: String,
  onValueChange: (String) -> Unit,
  modifier: Modifier = Modifier,
  placeholder: String = "",
  hint: String? = null,
  error: String? = null,
  prefix: String? = null,
  unit: String? = null,
  accessory: (@Composable () -> Unit)? = null,
  enabled: Boolean = true,
  singleLine: Boolean = true,
  minLines: Int = 1,
  keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
  keyboardActions: KeyboardActions = KeyboardActions.Default,
  visualTransformation: VisualTransformation = VisualTransformation.None,
) {
  val colors = FarmbridgeThemeTokens.colors
  var focused by remember { mutableStateOf(false) }

  val borderColor = when {
    !error.isNullOrBlank() -> colors.danger
    focused -> colors.accent
    else -> colors.border
  }

  Column(
    modifier = modifier.fillMaxWidth(),
    verticalArrangement = Arrangement.spacedBy(Space.Two),
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.SpaceBetween,
    ) {
      Text(
        text = label.uppercase(),
        style = FarmbridgeTextStyles.Label,
        color = colors.textSecondary,
      )
      if (accessory != null) {
        accessory()
      }
    }

    Row(
      modifier = Modifier
        .fillMaxWidth()
        .heightIn(min = if (singleLine) 52.dp else 96.dp)
        .clip(RoundedCornerShape(Radius.Control))
        .background(if (enabled) colors.backgroundElement else colors.backgroundSubtle)
        .border(if (focused) 1.5.dp else 1.dp, borderColor, RoundedCornerShape(Radius.Control))
        .padding(horizontal = Space.Three, vertical = Space.Three),
      verticalAlignment = if (singleLine) Alignment.CenterVertically else Alignment.Top,
    ) {
      if (!prefix.isNullOrEmpty()) {
        Text(
          text = prefix,
          style = FarmbridgeTextStyles.Figure,
          color = colors.textSecondary,
        )
        Spacer(modifier = Modifier.width(Space.Two))
      }

      Box(modifier = Modifier.weight(1f)) {
        if (value.isEmpty() && placeholder.isNotEmpty()) {
          Text(
            text = placeholder,
            style = FarmbridgeTextStyles.Body.copy(fontSize = 16.sp),
            color = colors.textSecondary.copy(alpha = 0.7f),
          )
        }
        BasicTextField(
          value = value,
          onValueChange = onValueChange,
          enabled = enabled,
          singleLine = singleLine,
          minLines = minLines,
          textStyle = FarmbridgeTextStyles.Body.copy(
            fontSize = 16.sp,
            color = colors.text,
          ),
          cursorBrush = SolidColor(colors.accent),
          keyboardOptions = keyboardOptions,
          keyboardActions = keyboardActions,
          visualTransformation = visualTransformation,
          modifier = Modifier
            .fillMaxWidth()
            .onFocusChanged { focused = it.isFocused },
        )
      }

      if (!unit.isNullOrEmpty()) {
        Spacer(modifier = Modifier.width(Space.Two))
        Text(
          text = unit,
          style = FarmbridgeTextStyles.SmallBold,
          color = colors.textSecondary,
        )
      }
    }

    if (!error.isNullOrBlank()) {
      FieldErrorText(message = error)
    } else if (!hint.isNullOrBlank()) {
      Text(
        text = hint,
        style = FarmbridgeTextStyles.BodySmall,
        color = colors.textSecondary,
      )
    }
  }
}

@Composable
fun FarmbridgeStepProgress(
  currentStep: Int,
  totalSteps: Int,
  currentStepFraction: Float,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  Row(
    modifier = modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.spacedBy(Space.Two),
  ) {
    for (index in 0 until totalSteps) {
      val target = when {
        index < currentStep -> 1f
        index == currentStep -> currentStepFraction.coerceIn(0.08f, 1f)
        else -> 0f
      }
      val animatedFraction by animateFloatAsState(
        targetValue = target,
        animationSpec = tween(durationMillis = 220),
        label = "step_$index",
      )
      Box(
        modifier = Modifier
          .weight(1f)
          .height(5.dp)
          .clip(RoundedCornerShape(999.dp))
          .background(colors.border.copy(alpha = 0.55f)),
      ) {
        if (animatedFraction > 0f) {
          Box(
            modifier = Modifier
              .fillMaxWidth(animatedFraction)
              .fillMaxHeight()
              .clip(RoundedCornerShape(999.dp))
              .background(colors.progress),
          )
        }
      }
    }
  }
}

@Composable
fun ChoiceChipRow(
  options: List<SegmentOption<String>>,
  selectedValue: String?,
  onSelect: (String) -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  Row(
    modifier = modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.spacedBy(Space.Two),
  ) {
    options.forEach { option ->
      val isSelected = option.value == selectedValue
      Box(
        modifier = Modifier
          .weight(1f)
          .heightIn(min = 48.dp)
          .clip(RoundedCornerShape(Radius.Control))
          .background(if (isSelected) colors.accentSoft else colors.backgroundElement)
          .border(
            width = if (isSelected) 1.5.dp else 1.dp,
            color = if (isSelected) colors.accent else colors.border,
            shape = RoundedCornerShape(Radius.Control),
          )
          .clickable(
            interactionSource = remember { MutableInteractionSource() },
            indication = null,
            role = Role.RadioButton,
            onClick = { onSelect(option.value) },
          )
          .semantics { selected = isSelected }
          .padding(horizontal = Space.Two, vertical = Space.Two),
        contentAlignment = Alignment.Center,
      ) {
        Text(
          text = option.label,
          style = FarmbridgeTextStyles.SmallBold,
          color = if (isSelected) colors.text else colors.textSecondary,
          maxLines = 1,
        )
      }
    }
  }
}
