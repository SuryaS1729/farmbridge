package com.surya7314.farmer.nativeapp.ui.theme

import androidx.compose.animation.ContentTransform
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith

/** Material 3 Emphasized motion specs for silky native screen and tab transitions. */
object FarmbridgeMotion {
  val EmphasizedDecelerate = CubicBezierEasing(0.05f, 0.7f, 0.1f, 1.0f)
  val EmphasizedAccelerate = CubicBezierEasing(0.3f, 0.0f, 0.8f, 0.15f)
  val StandardEasing = CubicBezierEasing(0.2f, 0.0f, 0.0f, 1.0f)

  /** Forward Shared-Axis X push transition (enters from right with subtle parallax exit). */
  fun pushTransition(): ContentTransform =
    (slideInHorizontally(
      animationSpec = tween(durationMillis = 340, easing = EmphasizedDecelerate),
      initialOffsetX = { (it * 0.22f).toInt() },
    ) + fadeIn(
      animationSpec = tween(durationMillis = 260, easing = EmphasizedDecelerate),
    )) togetherWith (slideOutHorizontally(
      animationSpec = tween(durationMillis = 300, easing = EmphasizedDecelerate),
      targetOffsetX = { -(it * 0.10f).toInt() },
    ) + fadeOut(
      animationSpec = tween(durationMillis = 160, easing = EmphasizedAccelerate),
    ))

  /** Reverse Shared-Axis X pop transition. */
  fun popTransition(): ContentTransform =
    (slideInHorizontally(
      animationSpec = tween(durationMillis = 320, easing = EmphasizedDecelerate),
      initialOffsetX = { -(it * 0.12f).toInt() },
    ) + fadeIn(
      animationSpec = tween(durationMillis = 220, easing = EmphasizedDecelerate),
    )) togetherWith (slideOutHorizontally(
      animationSpec = tween(durationMillis = 280, easing = EmphasizedDecelerate),
      targetOffsetX = { (it * 0.24f).toInt() },
    ) + fadeOut(
      animationSpec = tween(durationMillis = 180, easing = EmphasizedAccelerate),
    ))

  /** Native predictive-back gesture transition (subtle scale-down + slide). */
  fun predictivePopTransition(): ContentTransform =
    (scaleIn(
      animationSpec = tween(durationMillis = 300, easing = EmphasizedDecelerate),
      initialScale = 0.96f,
    ) + fadeIn(
      animationSpec = tween(durationMillis = 240, easing = EmphasizedDecelerate),
    )) togetherWith (scaleOut(
      animationSpec = tween(durationMillis = 260, easing = EmphasizedDecelerate),
      targetScale = 0.92f,
    ) + slideOutHorizontally(
      animationSpec = tween(durationMillis = 260, easing = EmphasizedDecelerate),
      targetOffsetX = { (it * 0.16f).toInt() },
    ) + fadeOut(
      animationSpec = tween(durationMillis = 200, easing = EmphasizedAccelerate),
    ))

  /** Material 3 fade-through transition for switching bottom navigation tabs. */
  fun tabTransition(): ContentTransform =
    (fadeIn(
      animationSpec = tween(durationMillis = 220, delayMillis = 50, easing = EmphasizedDecelerate),
    ) + scaleIn(
      animationSpec = tween(durationMillis = 220, delayMillis = 50, easing = EmphasizedDecelerate),
      initialScale = 0.97f,
    )) togetherWith fadeOut(
      animationSpec = tween(durationMillis = 110, easing = EmphasizedAccelerate),
    )
}
