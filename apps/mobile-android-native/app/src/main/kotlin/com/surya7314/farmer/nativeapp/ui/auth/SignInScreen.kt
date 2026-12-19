package com.surya7314.farmer.nativeapp.ui.auth

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.surya7314.farmer.nativeapp.domain.formatPhoneDisplay
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.components.FieldErrorText
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgePalette
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeThemeTokens
import com.surya7314.farmer.nativeapp.ui.theme.Radius
import com.surya7314.farmer.nativeapp.ui.theme.Space

@Composable
fun SignInRoute(
  viewModel: SignInViewModel,
  onBack: () -> Unit,
  onSignedIn: () -> Unit,
) {
  val uiState by viewModel.uiState.collectAsStateWithLifecycle()

  LaunchedEffect(uiState.signedIn) {
    if (uiState.signedIn) {
      onSignedIn()
    }
  }

  BackHandler(enabled = uiState.otpSent) {
    viewModel.changeNumber()
  }

  SignInScreen(
    uiState = uiState,
    onBack = {
      if (uiState.otpSent) viewModel.changeNumber() else onBack()
    },
    onPhoneChanged = viewModel::onPhoneChanged,
    onOtpChanged = viewModel::onOtpChanged,
    onSendCode = viewModel::sendCode,
    onVerifyCode = { viewModel.verifyCode() },
    onChangeNumber = viewModel::changeNumber,
  )
}

@Composable
fun SignInScreen(
  uiState: SignInUiState,
  onBack: () -> Unit,
  onPhoneChanged: (String) -> Unit,
  onOtpChanged: (String) -> Unit,
  onSendCode: () -> Unit,
  onVerifyCode: () -> Unit,
  onChangeNumber: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val colors = FarmbridgeThemeTokens.colors
  val background = if (colors.isDark) colors.background else FarmbridgePalette.Cream
  val phoneFocusRequester = remember { FocusRequester() }
  val otpFocusRequester = remember { FocusRequester() }

  LaunchedEffect(uiState.otpSent) {
    try {
      if (uiState.otpSent) otpFocusRequester.requestFocus() else phoneFocusRequester.requestFocus()
    } catch (_: Exception) {
      // Ignore focus request in previews/headless rendering.
    }
  }

  Column(
    modifier = modifier
      .fillMaxSize()
      .background(background)
      .statusBarsPadding()
      .navigationBarsPadding()
      .imePadding(),
  ) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = Space.Page - Space.Two, vertical = Space.Two),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      IconButton(onClick = onBack) {
        Icon(
          imageVector = Icons.AutoMirrored.Filled.ArrowBack,
          contentDescription = if (uiState.otpSent) "Change number" else "Back",
          tint = colors.text,
        )
      }
    }

    Column(
      modifier = Modifier
        .weight(1f)
        .widthIn(max = 430.dp)
        .fillMaxWidth()
        .align(Alignment.CenterHorizontally)
        .padding(horizontal = Space.Page, vertical = Space.Four),
      verticalArrangement = Arrangement.spacedBy(Space.Seven),
    ) {
      if (uiState.otpSent) {
        Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
          Text(
            text = "Enter the 6-digit code",
            style = FarmbridgeTextStyles.Display,
            color = colors.text,
          )
          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(Space.Two),
          ) {
            Text(
              text = "Sent to +91 ${formatPhoneDisplay(uiState.phoneDigits)}",
              style = FarmbridgeTextStyles.Body,
              color = colors.textSecondary,
            )
            Text(
              text = "Change",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.accent,
              modifier = Modifier
                .clickable(enabled = !uiState.verifying, onClick = onChangeNumber)
                .padding(vertical = 4.dp),
            )
          }
        }

        Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
          OtpCodeField(
            value = uiState.otpCode,
            onValueChange = onOtpChanged,
            enabled = !uiState.verifying,
            hasError = !uiState.error.isNullOrBlank(),
            focusRequester = otpFocusRequester,
          )

          FieldErrorText(message = uiState.error)

          if (uiState.resendInSeconds > 0) {
            Text(
              text = "Resend code in 0:${uiState.resendInSeconds.toString().padStart(2, '0')}",
              style = FarmbridgeTextStyles.BodySmall,
              color = colors.textSecondary,
            )
          } else {
            Text(
              text = if (uiState.sending) "Sending code…" else "Resend code",
              style = FarmbridgeTextStyles.SmallBold,
              color = colors.accent,
              modifier = Modifier
                .clickable(enabled = !uiState.sending, onClick = onSendCode)
                .padding(vertical = 4.dp),
            )
          }
        }
      } else {
        Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
          Text(
            text = "Enter your mobile number",
            style = FarmbridgeTextStyles.Display,
            color = colors.text,
          )
          Text(
            text = "We'll text you a 6-digit code to sign in.",
            style = FarmbridgeTextStyles.Body,
            color = colors.textSecondary,
          )
        }

        Column(verticalArrangement = Arrangement.spacedBy(Space.Three)) {
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .heightIn(min = 60.dp)
              .clip(RoundedCornerShape(Radius.Control))
              .background(colors.backgroundElement)
              .border(
                width = 1.dp,
                color = if (!uiState.error.isNullOrBlank()) colors.danger else colors.border,
                shape = RoundedCornerShape(Radius.Control),
              )
              .padding(horizontal = Space.Four),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Text(
              text = "+91",
              style = FarmbridgeTextStyles.Body.copy(
                fontSize = 20.sp,
                fontWeight = FontWeight.SemiBold,
              ),
              color = colors.text,
            )
            Spacer(modifier = Modifier.width(Space.Three))
            Box(
              modifier = Modifier
                .width(1.dp)
                .height(28.dp)
                .background(colors.border),
            )
            Spacer(modifier = Modifier.width(Space.Three))
            Box(modifier = Modifier.weight(1f)) {
              if (uiState.phoneDigits.isEmpty()) {
                Text(
                  text = "98765 43210",
                  style = FarmbridgeTextStyles.Body.copy(
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Medium,
                    letterSpacing = 0.5.sp,
                  ),
                  color = colors.textSecondary.copy(alpha = 0.65f),
                )
              }
              BasicTextField(
                value = uiState.phoneDigits,
                onValueChange = onPhoneChanged,
                enabled = !uiState.sending,
                singleLine = true,
                textStyle = FarmbridgeTextStyles.Body.copy(
                  fontSize = 20.sp,
                  fontWeight = FontWeight.Medium,
                  letterSpacing = 0.5.sp,
                  color = colors.text,
                ),
                cursorBrush = SolidColor(colors.accent),
                visualTransformation = IndianPhoneVisualTransformation,
                keyboardOptions = KeyboardOptions(
                  keyboardType = KeyboardType.Number,
                  imeAction = ImeAction.Done,
                ),
                keyboardActions = KeyboardActions(onDone = { onSendCode() }),
                modifier = Modifier
                  .fillMaxWidth()
                  .focusRequester(phoneFocusRequester),
              )
            }
          }

          FieldErrorText(message = uiState.error)
        }
      }
    }

    Column(
      modifier = Modifier
        .widthIn(max = 430.dp)
        .fillMaxWidth()
        .align(Alignment.CenterHorizontally)
        .padding(horizontal = Space.Page, vertical = Space.Four),
      verticalArrangement = Arrangement.spacedBy(Space.Three),
    ) {
      if (uiState.otpSent) {
        FarmbridgeButton(
          label = "Verify and continue",
          onClick = onVerifyCode,
          loading = uiState.verifying,
          enabled = uiState.canVerifyCode,
        )
      } else {
        FarmbridgeButton(
          label = "Continue",
          onClick = onSendCode,
          loading = uiState.sending,
          enabled = uiState.canSendCode,
        )
        Text(
          text = "Standard SMS rates may apply.",
          style = FarmbridgeTextStyles.BodySmall,
          color = colors.textSecondary,
          textAlign = TextAlign.Center,
          modifier = Modifier.fillMaxWidth(),
        )
      }
    }
  }
}

@Composable
private fun OtpCodeField(
  value: String,
  onValueChange: (String) -> Unit,
  enabled: Boolean,
  hasError: Boolean,
  focusRequester: FocusRequester,
) {
  val colors = FarmbridgeThemeTokens.colors
  BasicTextField(
    value = value,
    onValueChange = onValueChange,
    enabled = enabled,
    singleLine = true,
    keyboardOptions = KeyboardOptions(
      keyboardType = KeyboardType.NumberPassword,
      imeAction = ImeAction.Done,
    ),
    modifier = Modifier
      .fillMaxWidth()
      .focusRequester(focusRequester),
    decorationBox = {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(Space.Two),
      ) {
        for (index in 0 until SignInUiState.OTP_LENGTH) {
          val char = value.getOrNull(index)?.toString().orEmpty()
          val isActive = index == value.length && enabled
          val borderColor = when {
            hasError -> colors.danger
            isActive -> colors.accent
            char.isNotEmpty() -> colors.text
            else -> colors.border
          }
          Box(
            modifier = Modifier
              .weight(1f)
              .height(60.dp)
              .clip(RoundedCornerShape(Radius.Control))
              .background(colors.backgroundElement)
              .border(
                width = if (isActive) 1.5.dp else 1.dp,
                color = borderColor,
                shape = RoundedCornerShape(Radius.Control),
              ),
            contentAlignment = Alignment.Center,
          ) {
            if (char.isNotEmpty()) {
              Text(
                text = char,
                style = FarmbridgeTextStyles.OtpDigit,
                color = colors.text,
              )
            } else if (isActive) {
              Box(
                modifier = Modifier
                  .size(width = 2.dp, height = 22.dp)
                  .background(colors.accent),
              )
            }
          }
        }
      }
    },
  )
}

private object IndianPhoneVisualTransformation : VisualTransformation {
  override fun filter(text: AnnotatedString): TransformedText {
    val formatted = formatPhoneDisplay(text.text)
    val mapping = object : OffsetMapping {
      override fun originalToTransformed(offset: Int): Int =
        if (offset <= 5) offset else offset + 1

      override fun transformedToOriginal(offset: Int): Int =
        if (offset <= 5) offset else (offset - 1).coerceAtMost(text.length)
    }
    return TransformedText(AnnotatedString(formatted), mapping)
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun SignInPhonePreview() {
  FarmbridgeTheme(darkTheme = false) {
    SignInScreen(
      uiState = SignInUiState(phoneDigits = "9876543210"),
      onBack = {},
      onPhoneChanged = {},
      onOtpChanged = {},
      onSendCode = {},
      onVerifyCode = {},
      onChangeNumber = {},
    )
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun SignInOtpPreview() {
  FarmbridgeTheme(darkTheme = false) {
    SignInScreen(
      uiState = SignInUiState(
        phoneDigits = "9876543210",
        otpSent = true,
        otpCode = "482",
        resendInSeconds = 24,
      ),
      onBack = {},
      onPhoneChanged = {},
      onOtpChanged = {},
      onSendCode = {},
      onVerifyCode = {},
      onChangeNumber = {},
    )
  }
}
