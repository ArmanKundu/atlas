/**
 * Maths formula sheets: the standard results a VCE Mathematical Methods or General Mathematics
 * student uses, written in LaTeX for KaTeX. Typed from standard mathematics, not copied from any
 * official sheet.
 */

export interface FormulaItem {
  name: string
  tex: string
  note?: string
}

export interface FormulaSection {
  title: string
  items: FormulaItem[]
}

export const FORMULA_COURSES = ['methods', 'general'] as const
export type FormulaCourse = (typeof FORMULA_COURSES)[number]

export const FORMULA_COURSE_LABELS: Record<FormulaCourse, string> = {
  methods: 'Mathematical Methods',
  general: 'General Mathematics',
}

export const FORMULA_SHEETS: Record<FormulaCourse, FormulaSection[]> = {
  methods: [
    {
      title: 'Mensuration',
      items: [
        { name: 'Area of a trapezium', tex: 'A = \\tfrac{1}{2}(a + b)h' },
        { name: 'Curved surface area of a cylinder', tex: 'A = 2\\pi r h' },
        { name: 'Volume of a cylinder', tex: 'V = \\pi r^2 h' },
        { name: 'Volume of a cone', tex: 'V = \\tfrac{1}{3}\\pi r^2 h' },
        { name: 'Volume of a pyramid', tex: 'V = \\tfrac{1}{3}Ah' },
        { name: 'Volume of a sphere', tex: 'V = \\tfrac{4}{3}\\pi r^3' },
        { name: 'Area of a triangle', tex: 'A = \\tfrac{1}{2}bc\\sin A' },
      ],
    },
    {
      title: 'Calculus',
      items: [
        { name: 'Power rule', tex: '\\frac{d}{dx}\\left(x^n\\right) = nx^{n-1}' },
        {
          name: 'Antiderivative of a power',
          tex: '\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + c',
          note: 'n ≠ −1',
        },
        {
          name: 'Linear powers',
          tex: '\\int (ax+b)^n\\,dx = \\frac{(ax+b)^{n+1}}{a(n+1)} + c',
          note: 'n ≠ −1',
        },
        { name: 'Exponential', tex: '\\frac{d}{dx}\\left(e^{ax}\\right) = ae^{ax}' },
        {
          name: 'Antiderivative of an exponential',
          tex: '\\int e^{ax}\\,dx = \\frac{1}{a}e^{ax} + c',
        },
        { name: 'Logarithm', tex: '\\frac{d}{dx}\\left(\\log_e x\\right) = \\frac{1}{x}' },
        { name: 'Antiderivative of 1/x', tex: '\\int \\frac{1}{x}\\,dx = \\log_e |x| + c' },
        { name: 'Sine', tex: '\\frac{d}{dx}\\left(\\sin(ax)\\right) = a\\cos(ax)' },
        { name: 'Cosine', tex: '\\frac{d}{dx}\\left(\\cos(ax)\\right) = -a\\sin(ax)' },
        {
          name: 'Tangent',
          tex: '\\frac{d}{dx}\\left(\\tan(ax)\\right) = \\frac{a}{\\cos^2(ax)} = a\\sec^2(ax)',
        },
        {
          name: 'Antiderivative of sine',
          tex: '\\int \\sin(ax)\\,dx = -\\frac{1}{a}\\cos(ax) + c',
        },
        {
          name: 'Antiderivative of cosine',
          tex: '\\int \\cos(ax)\\,dx = \\frac{1}{a}\\sin(ax) + c',
        },
        { name: 'Product rule', tex: '\\frac{d}{dx}(uv) = u\\frac{dv}{dx} + v\\frac{du}{dx}' },
        {
          name: 'Quotient rule',
          tex: '\\frac{d}{dx}\\left(\\frac{u}{v}\\right) = \\frac{v\\frac{du}{dx} - u\\frac{dv}{dx}}{v^2}',
        },
        { name: 'Chain rule', tex: '\\frac{dy}{dx} = \\frac{dy}{du}\\cdot\\frac{du}{dx}' },
        {
          name: 'Average value',
          tex: '\\frac{1}{b-a}\\int_a^b f(x)\\,dx',
          note: 'of f over [a, b]',
        },
        {
          name: 'Trapezium rule',
          tex: '\\frac{b-a}{2n}\\left[f(x_0) + 2f(x_1) + \\dots + 2f(x_{n-1}) + f(x_n)\\right]',
        },
        { name: 'Newton’s method', tex: "x_{n+1} = x_n - \\frac{f(x_n)}{f'(x_n)}" },
      ],
    },
    {
      title: 'Probability',
      items: [
        { name: 'Addition rule', tex: '\\Pr(A \\cup B) = \\Pr(A) + \\Pr(B) - \\Pr(A \\cap B)' },
        {
          name: 'Conditional probability',
          tex: '\\Pr(A \\mid B) = \\frac{\\Pr(A \\cap B)}{\\Pr(B)}',
        },
        { name: 'Mean (discrete)', tex: '\\mu = \\mathrm{E}(X) = \\sum x\\,p(x)' },
        {
          name: 'Variance',
          tex: '\\sigma^2 = \\operatorname{Var}(X) = \\sum (x-\\mu)^2 p(x) = \\mathrm{E}(X^2) - \\mu^2',
        },
        {
          name: 'Binomial',
          tex: '\\Pr(X = x) = \\binom{n}{x} p^x (1-p)^{n-x}',
          note: 'mean np, variance np(1 − p)',
        },
        { name: 'Mean (continuous)', tex: '\\mu = \\int_{-\\infty}^{\\infty} x f(x)\\,dx' },
        {
          name: 'Variance (continuous)',
          tex: '\\sigma^2 = \\int_{-\\infty}^{\\infty} (x-\\mu)^2 f(x)\\,dx',
        },
        { name: 'Standard normal', tex: 'Z = \\frac{X - \\mu}{\\sigma}' },
        { name: 'Sample proportion', tex: '\\hat{P} = \\frac{X}{n}' },
        {
          name: 'Standard deviation of the sample proportion',
          tex: '\\operatorname{sd}(\\hat{P}) = \\sqrt{\\frac{p(1-p)}{n}}',
        },
        {
          name: 'Approximate confidence interval',
          tex: '\\left(\\hat{p} - z\\sqrt{\\frac{\\hat{p}(1-\\hat{p})}{n}},\\ \\hat{p} + z\\sqrt{\\frac{\\hat{p}(1-\\hat{p})}{n}}\\right)',
          note: 'z ≈ 1.96 for 95%',
        },
      ],
    },
  ],
  general: [
    {
      title: 'Data analysis',
      items: [
        { name: 'Mean', tex: '\\bar{x} = \\frac{\\sum x}{n}' },
        { name: 'Standardised score', tex: 'z = \\frac{x - \\bar{x}}{s_x}' },
        { name: 'Outliers (lower fence)', tex: 'Q_1 - 1.5 \\times \\mathrm{IQR}' },
        { name: 'Outliers (upper fence)', tex: 'Q_3 + 1.5 \\times \\mathrm{IQR}' },
        {
          name: 'Least squares line',
          tex: 'y = a + bx,\\quad b = r\\frac{s_y}{s_x},\\quad a = \\bar{y} - b\\bar{x}',
        },
        { name: 'Residual', tex: '\\text{residual} = \\text{actual} - \\text{predicted}' },
        {
          name: 'Seasonal index',
          tex: '\\text{seasonal index} = \\frac{\\text{value for season}}{\\text{seasonal average}}',
        },
        {
          name: 'Deseasonalised value',
          tex: '\\frac{\\text{actual value}}{\\text{seasonal index}}',
        },
      ],
    },
    {
      title: 'Recursion and financial modelling',
      items: [
        {
          name: 'Arithmetic (linear growth or decay)',
          tex: 'u_{n+1} = u_n + d,\\quad u_n = u_0 + nd',
        },
        {
          name: 'Geometric (compound growth or decay)',
          tex: 'u_{n+1} = Ru_n,\\quad u_n = R^n u_0',
        },
        { name: 'First-order linear recurrence', tex: 'u_{n+1} = Ru_n + d' },
        { name: 'Simple interest', tex: 'I = \\frac{Prn}{100}' },
        { name: 'Compound interest', tex: 'A = P\\left(1 + \\frac{r}{100}\\right)^n' },
        {
          name: 'Effective annual rate',
          tex: 'r_{\\text{effective}} = \\left[\\left(1 + \\frac{r}{100n}\\right)^n - 1\\right] \\times 100\\%',
        },
        {
          name: 'Reducing balance depreciation',
          tex: 'V_{n+1} = \\left(1 - \\frac{r}{100}\\right)V_n',
        },
        {
          name: 'Unit cost depreciation',
          tex: 'V_{n+1} = V_n - ku',
          note: 'k = cost per unit, u = units used',
        },
        {
          name: 'Reducing balance loan or annuity',
          tex: 'V_{n+1} = RV_n - d',
          note: 'R = 1 + r/100 per period',
        },
        { name: 'Perpetuity payment', tex: 'Q = \\frac{r}{100}V_0' },
      ],
    },
    {
      title: 'Matrices',
      items: [
        {
          name: 'Determinant (2 × 2)',
          tex: '\\det\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix} = ad - bc',
        },
        {
          name: 'Inverse (2 × 2)',
          tex: 'A^{-1} = \\frac{1}{ad - bc}\\begin{bmatrix} d & -b \\\\ -c & a \\end{bmatrix}',
        },
        { name: 'Transition matrix', tex: 'S_{n+1} = TS_n' },
        { name: 'Transition with addition', tex: 'S_{n+1} = TS_n + B' },
      ],
    },
    {
      title: 'Networks and geometry',
      items: [
        { name: 'Euler’s formula', tex: 'v + f = e + 2', note: 'connected planar graph' },
        { name: 'Pythagoras', tex: 'a^2 + b^2 = c^2' },
        { name: 'Sine rule', tex: '\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C}' },
        { name: 'Cosine rule', tex: 'c^2 = a^2 + b^2 - 2ab\\cos C' },
        {
          name: 'Heron’s formula',
          tex: 'A = \\sqrt{s(s-a)(s-b)(s-c)},\\quad s = \\tfrac{1}{2}(a+b+c)',
        },
        { name: 'Arc length', tex: 'l = \\frac{\\theta}{360} \\times 2\\pi r' },
      ],
    },
  ],
}
