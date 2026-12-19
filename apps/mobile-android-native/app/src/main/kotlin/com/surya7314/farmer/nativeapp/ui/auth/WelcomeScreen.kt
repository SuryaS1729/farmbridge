package com.surya7314.farmer.nativeapp.ui.auth

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.surya7314.farmer.nativeapp.R
import com.surya7314.farmer.nativeapp.ui.components.FarmbridgeButton
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgePalette
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTextStyles
import com.surya7314.farmer.nativeapp.ui.theme.FarmbridgeTheme
import com.surya7314.farmer.nativeapp.ui.theme.Space

/**
 * The first screen a signed-out farmer sees. Keeps light colours over the cream hero photo
 * in dark mode too, matching apps/mobile/src/app/(auth)/index.tsx.
 */
@Composable
fun WelcomeScreen(
  onBegin: () -> Unit,
  modifier: Modifier = Modifier,
) {
  Box(
    modifier = modifier
      .fillMaxSize()
      .background(FarmbridgePalette.Cream),
  ) {
    Image(
      painter = painterResource(id = R.drawable.startscreen),
      contentDescription = "A smiling farmer holding a basket of fresh harvest in his field",
      contentScale = ContentScale.Crop,
      modifier = Modifier
        .fillMaxWidth()
        .aspectRatio(941f / 1672f)
        .align(Alignment.TopCenter),
    )

    Column(
      modifier = Modifier
        .align(Alignment.BottomCenter)
        .widthIn(max = 430.dp)
        .fillMaxWidth()
        .navigationBarsPadding()
        .padding(horizontal = Space.Page, vertical = Space.Four),
      verticalArrangement = Arrangement.spacedBy(Space.Five),
    ) {
      Column(verticalArrangement = Arrangement.spacedBy(Space.Two)) {
        Text(
          text = "FARMBRIDGE · ANDHRA PRADESH",
          style = FarmbridgeTextStyles.Label,
          color = FarmbridgePalette.Muted,
        )
        Text(
          text = "Sell your cocoa at a fair price.",
          style = FarmbridgeTextStyles.Display,
          color = FarmbridgePalette.Ink,
        )
        Text(
          text = "Get a quote, set a pickup and get paid, all from your phone.",
          style = FarmbridgeTextStyles.Body,
          color = FarmbridgePalette.Muted,
        )
      }

      FarmbridgeButton(
        label = "Let's begin  →",
        onClick = onBegin,
      )
    }
  }
}

@Preview(showBackground = true, widthDp = 390, heightDp = 844)
@Composable
private fun WelcomeScreenPreview() {
  FarmbridgeTheme(darkTheme = false) {
    WelcomeScreen(onBegin = {})
  }
}
