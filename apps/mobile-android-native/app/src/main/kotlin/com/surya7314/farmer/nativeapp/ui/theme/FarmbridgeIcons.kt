package com.surya7314.farmer.nativeapp.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/**
 * Lightweight Material-style vector icons so we keep build speed fast and release APK tiny
 * without pulling in the entire 25 MB material-icons-extended artifact.
 */
object FarmbridgeIcons {

  val ChevronRight: ImageVector by lazy {
    materialVector("ChevronRight") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(9.29f, 6.71f)
        curveTo(8.9f, 7.1f, 8.9f, 7.73f, 9.29f, 8.12f)
        lineTo(13.17f, 12f)
        lineTo(9.29f, 15.88f)
        curveTo(8.9f, 16.27f, 8.9f, 16.9f, 9.29f, 17.29f)
        curveTo(9.68f, 17.68f, 10.31f, 17.68f, 10.7f, 17.29f)
        lineTo(15.29f, 12.7f)
        curveTo(15.68f, 12.31f, 15.68f, 11.68f, 15.29f, 11.29f)
        lineTo(10.7f, 6.7f)
        curveTo(10.32f, 6.32f, 9.68f, 6.32f, 9.29f, 6.71f)
        close()
      }
    }
  }

  val TrendingUp: ImageVector by lazy {
    materialVector("TrendingUp") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(16f, 6f)
        lineTo(18.29f, 8.29f)
        lineTo(13.41f, 13.17f)
        lineTo(9.41f, 9.17f)
        lineTo(2f, 16.59f)
        lineTo(3.41f, 18f)
        lineTo(9.41f, 12f)
        lineTo(13.41f, 16f)
        lineTo(19.71f, 9.71f)
        lineTo(22f, 12f)
        verticalLineTo(6f)
        horizontalLineTo(16f)
        close()
      }
    }
  }

  val Receipt: ImageVector by lazy {
    materialVector("Receipt") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(19.5f, 3.5f)
        lineTo(18f, 2f)
        lineTo(16.5f, 3.5f)
        lineTo(15f, 2f)
        lineTo(13.5f, 3.5f)
        lineTo(12f, 2f)
        lineTo(10.5f, 3.5f)
        lineTo(9f, 2f)
        lineTo(7.5f, 3.5f)
        lineTo(6f, 2f)
        verticalLineTo(22f)
        lineTo(7.5f, 20.5f)
        lineTo(9f, 22f)
        lineTo(10.5f, 20.5f)
        lineTo(12f, 22f)
        lineTo(13.5f, 20.5f)
        lineTo(15f, 22f)
        lineTo(16.5f, 20.5f)
        lineTo(18f, 22f)
        lineTo(19.5f, 20.5f)
        lineTo(21f, 22f)
        verticalLineTo(2f)
        lineTo(19.5f, 3.5f)
        close()
        moveTo(19f, 19.09f)
        horizontalLineTo(8f)
        verticalLineTo(4.91f)
        horizontalLineTo(19f)
        verticalLineTo(19.09f)
        close()
        moveTo(10f, 8f)
        horizontalLineTo(17f)
        verticalLineTo(10f)
        horizontalLineTo(10f)
        close()
        moveTo(10f, 12f)
        horizontalLineTo(17f)
        verticalLineTo(14f)
        horizontalLineTo(10f)
        close()
        moveTo(10f, 16f)
        horizontalLineTo(14f)
        verticalLineTo(18f)
        horizontalLineTo(10f)
        close()
      }
    }
  }

  val LocalShipping: ImageVector by lazy {
    materialVector("LocalShipping") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(20f, 8f)
        horizontalLineTo(17f)
        verticalLineTo(4f)
        horizontalLineTo(3f)
        curveTo(1.9f, 4f, 1f, 4.9f, 1f, 6f)
        verticalLineTo(17f)
        horizontalLineTo(3f)
        curveTo(3f, 18.66f, 4.34f, 20f, 6f, 20f)
        reflectiveCurveTo(9f, 18.66f, 9f, 17f)
        horizontalLineTo(15f)
        curveTo(15f, 18.66f, 16.34f, 20f, 18f, 20f)
        reflectiveCurveTo(21f, 18.66f, 21f, 17f)
        horizontalLineTo(23f)
        verticalLineTo(12f)
        lineTo(20f, 8f)
        close()
        moveTo(6f, 18.5f)
        curveTo(5.17f, 18.5f, 4.5f, 17.83f, 4.5f, 17f)
        reflectiveCurveTo(5.17f, 15.5f, 6f, 15.5f)
        reflectiveCurveTo(7.5f, 16.17f, 7.5f, 17f)
        reflectiveCurveTo(6.83f, 18.5f, 6f, 18.5f)
        close()
        moveTo(19.5f, 9.5f)
        lineTo(21.46f, 12f)
        horizontalLineTo(17f)
        verticalLineTo(9.5f)
        horizontalLineTo(19.5f)
        close()
        moveTo(18f, 18.5f)
        curveTo(17.17f, 18.5f, 16.5f, 17.83f, 16.5f, 17f)
        reflectiveCurveTo(17.17f, 15.5f, 18f, 15.5f)
        reflectiveCurveTo(19.5f, 16.17f, 19.5f, 17f)
        reflectiveCurveTo(18.83f, 18.5f, 18f, 18.5f)
        close()
      }
    }
  }

  val School: ImageVector by lazy {
    materialVector("School") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(5f, 13.18f)
        verticalLineTo(17.18f)
        lineTo(12f, 21f)
        lineTo(19f, 17.18f)
        verticalLineTo(13.18f)
        lineTo(12f, 17f)
        lineTo(5f, 13.18f)
        close()
        moveTo(12f, 3f)
        lineTo(1f, 9f)
        lineTo(12f, 15f)
        lineTo(21f, 10.09f)
        verticalLineTo(17f)
        horizontalLineTo(23f)
        verticalLineTo(9f)
        lineTo(12f, 3f)
        close()
      }
    }
  }

  val AccountBalance: ImageVector by lazy {
    materialVector("AccountBalance") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(4f, 10f)
        verticalLineTo(17f)
        horizontalLineTo(7f)
        verticalLineTo(10f)
        horizontalLineTo(4f)
        close()
        moveTo(10f, 10f)
        verticalLineTo(17f)
        horizontalLineTo(13f)
        verticalLineTo(10f)
        horizontalLineTo(10f)
        close()
        moveTo(2f, 22f)
        horizontalLineTo(21f)
        verticalLineTo(19f)
        horizontalLineTo(2f)
        verticalLineTo(22f)
        close()
        moveTo(16f, 10f)
        verticalLineTo(17f)
        horizontalLineTo(19f)
        verticalLineTo(10f)
        horizontalLineTo(16f)
        close()
        moveTo(11.5f, 1f)
        lineTo(2f, 6f)
        verticalLineTo(8f)
        horizontalLineTo(21f)
        verticalLineTo(6f)
        lineTo(11.5f, 1f)
        close()
      }
    }
  }

  val Calendar: ImageVector by lazy {
    materialVector("Calendar") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(19f, 4f)
        horizontalLineTo(18f)
        verticalLineTo(2f)
        horizontalLineTo(16f)
        verticalLineTo(4f)
        horizontalLineTo(8f)
        verticalLineTo(2f)
        horizontalLineTo(6f)
        verticalLineTo(4f)
        horizontalLineTo(5f)
        curveTo(3.89f, 4f, 3.01f, 4.9f, 3.01f, 6f)
        lineTo(3f, 20f)
        curveTo(3f, 21.1f, 3.89f, 22f, 5f, 22f)
        horizontalLineTo(19f)
        curveTo(20.1f, 22f, 21f, 21.1f, 21f, 20f)
        verticalLineTo(6f)
        curveTo(21f, 4.9f, 20.1f, 4f, 19f, 4f)
        close()
        moveTo(19f, 20f)
        horizontalLineTo(5f)
        verticalLineTo(10f)
        horizontalLineTo(19f)
        verticalLineTo(20f)
        close()
        moveTo(19f, 8f)
        horizontalLineTo(5f)
        verticalLineTo(6f)
        horizontalLineTo(19f)
        verticalLineTo(8f)
        close()
      }
    }
  }

  val Logout: ImageVector by lazy {
    materialVector("Logout") {
      path(fill = SolidColor(Color.Black)) {
        moveTo(17f, 7f)
        lineTo(15.59f, 8.41f)
        lineTo(18.17f, 11f)
        horizontalLineTo(8f)
        verticalLineTo(13f)
        horizontalLineTo(18.17f)
        lineTo(15.59f, 15.58f)
        lineTo(17f, 17f)
        lineTo(22f, 12f)
        lineTo(17f, 7f)
        close()
        moveTo(4f, 5f)
        horizontalLineTo(12f)
        verticalLineTo(3f)
        horizontalLineTo(4f)
        curveTo(2.9f, 3f, 2f, 3.9f, 2f, 5f)
        verticalLineTo(19f)
        curveTo(2f, 20.1f, 2.9f, 21f, 4f, 21f)
        horizontalLineTo(12f)
        verticalLineTo(19f)
        horizontalLineTo(4f)
        verticalLineTo(5f)
        close()
      }
    }
  }

  private inline fun materialVector(
    name: String,
    block: ImageVector.Builder.() -> Unit,
  ): ImageVector = ImageVector.Builder(
    name = name,
    defaultWidth = 24.dp,
    defaultHeight = 24.dp,
    viewportWidth = 24f,
    viewportHeight = 24f,
  ).apply(block).build()
}
