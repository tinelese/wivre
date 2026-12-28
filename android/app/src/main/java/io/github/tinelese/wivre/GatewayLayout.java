package io.github.tinelese.wivre;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;

/** Native chooser surfaces. All dimensions are based on the current window, not on a device class. */
final class GatewayLayout {
    private GatewayLayout() {}

    static final class Column extends LinearLayout {
        Column(Context context) {
            super(context);
            setOrientation(VERTICAL);
        }

        @Override protected void onMeasure(int width, int height) {
            int limit = Math.round(984 * getResources().getDisplayMetrics().density);
            int available = MeasureSpec.getSize(width);
            super.onMeasure(MeasureSpec.makeMeasureSpec(Math.min(available, limit), MeasureSpec.EXACTLY), height);
        }
    }

    /** Re-measure the existing cards in split screen or on rotation. In
     * particular, never recreate a dialog, focused address or active session. */
    static final class Cards extends ViewGroup {
        private int columns;
        private final int gap;

        Cards(Context context) {
            super(context);
            gap = Math.round(16 * getResources().getDisplayMetrics().density);
            setClipChildren(false);
            setClipToPadding(false);
        }

        @Override protected LayoutParams generateDefaultLayoutParams() {
            return new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT);
        }

        @Override protected void onMeasure(int widthSpec, int heightSpec) {
            int width = MeasureSpec.getSize(widthSpec);
            float density = getResources().getDisplayMetrics().density;
            float font = getResources().getConfiguration().fontScale;
            int minCard = Math.round((300 + 88 * Math.max(0, font - 1)) * density);
            columns = width >= minCard * 2 + gap && getChildCount() > 1 ? 2 : 1;
            int cell = (width - gap * (columns - 1)) / columns;
            int childWidth = MeasureSpec.makeMeasureSpec(cell, MeasureSpec.EXACTLY);
            int free = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED);
            int height = 0;
            for (int i = 0; i < getChildCount(); i += columns) {
                int end = Math.min(getChildCount(), i + columns);
                int row = 0;
                for (int j = i; j < end; j++) {
                    View card = getChildAt(j);
                    card.measure(childWidth, free);
                    row = Math.max(row, card.getMeasuredHeight());
                }
                for (int j = i; j < end; j++) {
                    View card = getChildAt(j);
                    if (card.getMeasuredHeight() < row) {
                        card.measure(childWidth, MeasureSpec.makeMeasureSpec(row, MeasureSpec.EXACTLY));
                    }
                }
                height += row + (i > 0 ? gap : 0);
            }
            setMeasuredDimension(width, resolveSize(height, heightSpec));
        }

        @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
            int y = 0;
            boolean rtl = getLayoutDirection() == LAYOUT_DIRECTION_RTL;
            for (int i = 0; i < getChildCount(); i++) {
                View card = getChildAt(i);
                int w = card.getMeasuredWidth();
                int h = card.getMeasuredHeight();
                int x = (i % columns) * (w + gap);
                if (rtl) x = getWidth() - x - w;
                card.layout(x, y, x + w, y + h);
                if (i % columns == columns - 1) y += h + gap;
            }
        }
    }

    /** Static glass underlay. No screenshot, animation timer or bitmap allocation. */
    static final class Ridge extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path[] lines = new Path[24];
        private final boolean night;
        private Shader glow, edge;

        Ridge(Context context) {
            super(context);
            night = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                    == android.content.res.Configuration.UI_MODE_NIGHT_YES;
            setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            for (int i = 0; i < lines.length; i++) lines[i] = new Path();
        }

        @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
            if (w <= 0 || h <= 0) return;
            float density = getResources().getDisplayMetrics().density;
            float y = Math.min(315 * density, h * .36f);
            glow = new RadialGradient(w * .92f, y * .66f, Math.max(w * .68f, y),
                    night ? 0x77eb371d : 0x42ff6a40, 0x00ef3315, Shader.TileMode.CLAMP);
            edge = new LinearGradient(w * .24f, 0, w, 0,
                    new int[] {0x00ef3816, 0x99f43119, 0xfffa6032}, null, Shader.TileMode.CLAMP);
            for (int i = 0; i < lines.length; i++) {
                float t = i / (float) (lines.length - 1);
                Path line = lines[i];
                line.rewind();
                line.moveTo(w * .15f, y * (1.01f + t * .12f));
                line.cubicTo(w * .36f, y * (.78f - t * .35f), w * .66f, y * (1.05f + t * .13f),
                        w * .78f, y * (.55f + t * .21f));
                line.cubicTo(w * .86f, y * (.31f + t * .2f), w * .98f, y * (.42f + t * .31f),
                        w * 1.03f, y * (.28f + t * .4f));
            }
        }

        @Override protected void onDraw(Canvas canvas) {
            if (glow == null) return;
            paint.setStyle(Paint.Style.FILL);
            paint.setAlpha(255);
            paint.setShader(glow);
            canvas.drawRect(0, 0, getWidth(), getHeight(), paint);
            paint.setStyle(Paint.Style.STROKE);
            paint.setShader(edge);
            paint.setStrokeWidth(Math.max(1f, getResources().getDisplayMetrics().density * .75f));
            for (int i = 0; i < lines.length; i++) {
                paint.setAlpha(i == 0 || i == lines.length - 1 ? 185 : 48);
                canvas.drawPath(lines[i], paint);
            }
        }
    }
}
