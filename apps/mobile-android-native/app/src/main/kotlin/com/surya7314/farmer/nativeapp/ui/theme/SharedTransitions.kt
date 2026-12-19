package com.surya7314.farmer.nativeapp.ui.theme

import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed

@OptIn(ExperimentalSharedTransitionApi::class)
val LocalSharedTransitionScope = compositionLocalOf<SharedTransitionScope?> { null }

val LocalNavVisibilityScope = compositionLocalOf<AnimatedVisibilityScope?> { null }

/**
 * Applies Material 3 shared-bounds morphing when inside SharedTransitionLayout + NavDisplay,
 * and safely no-ops inside isolated @Previews.
 */
@OptIn(ExperimentalSharedTransitionApi::class)
fun Modifier.farmbridgeSharedBounds(key: String): Modifier = composed {
  val sharedScope = LocalSharedTransitionScope.current
  val visScope = LocalNavVisibilityScope.current
  if (sharedScope != null && visScope != null) {
    with(sharedScope) {
      this@composed.sharedBounds(
        sharedContentState = rememberSharedContentState(key = key),
        animatedVisibilityScope = visScope,
      )
    }
  } else {
    this
  }
}
