/**
 * Maths formula sheets: the standard results a VCE Mathematical Methods, Specialist Mathematics or
 * General Mathematics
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

export const FORMULA_COURSES = ['methods', 'specialist', 'general'] as const
export type FormulaCourse = (typeof FORMULA_COURSES)[number]

export const FORMULA_COURSE_LABELS: Record<FormulaCourse, string> = {
  methods: 'Mathematical Methods',
  specialist: 'Specialist Mathematics',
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
  specialist: [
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
        { name: 'Sine rule', tex: '\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C}' },
        { name: 'Cosine rule', tex: 'c^2 = a^2 + b^2 - 2ab\\cos C' },
      ],
    },
    {
      title: 'Circular functions',
      items: [
        { name: 'Pythagorean identity', tex: '\\cos^2 x + \\sin^2 x = 1' },
        { name: 'Secant identity', tex: '1 + \\tan^2 x = \\sec^2 x' },
        { name: 'Cosecant identity', tex: '\\cot^2 x + 1 = \\csc^2 x' },
        { name: 'Sine of a sum', tex: '\\sin(x \\pm y) = \\sin x\\cos y \\pm \\cos x\\sin y' },
        { name: 'Cosine of a sum', tex: '\\cos(x \\pm y) = \\cos x\\cos y \\mp \\sin x\\sin y' },
        {
          name: 'Tangent of a sum',
          tex: '\\tan(x \\pm y) = \\frac{\\tan x \\pm \\tan y}{1 \\mp \\tan x\\tan y}',
        },
        {
          name: 'Double angle: cosine',
          tex: '\\cos 2x = \\cos^2 x - \\sin^2 x = 2\\cos^2 x - 1 = 1 - 2\\sin^2 x',
        },
        { name: 'Double angle: sine', tex: '\\sin 2x = 2\\sin x\\cos x' },
        { name: 'Double angle: tangent', tex: '\\tan 2x = \\frac{2\\tan x}{1 - \\tan^2 x}' },
      ],
    },
    {
      title: 'Complex numbers',
      items: [
        {
          name: 'Polar form',
          tex: 'z = x + yi = r(\\cos\\theta + i\\sin\\theta) = r\\operatorname{cis}\\theta',
        },
        { name: 'Modulus', tex: '|z| = \\sqrt{x^2 + y^2} = r' },
        { name: 'Argument', tex: '-\\pi < \\operatorname{Arg} z \\le \\pi' },
        { name: 'Product', tex: 'z_1 z_2 = r_1 r_2 \\operatorname{cis}(\\theta_1 + \\theta_2)' },
        {
          name: 'Quotient',
          tex: '\\frac{z_1}{z_2} = \\frac{r_1}{r_2}\\operatorname{cis}(\\theta_1 - \\theta_2)',
        },
        { name: 'De Moivre’s theorem', tex: 'z^n = r^n \\operatorname{cis}(n\\theta)' },
      ],
    },
    {
      title: 'Vectors',
      items: [
        {
          name: 'Vector in three dimensions',
          tex: '\\mathbf{r} = x\\mathbf{i} + y\\mathbf{j} + z\\mathbf{k}',
        },
        { name: 'Magnitude', tex: '|\\mathbf{r}| = \\sqrt{x^2 + y^2 + z^2}' },
        {
          name: 'Scalar (dot) product',
          tex: '\\mathbf{a}\\cdot\\mathbf{b} = |\\mathbf{a}||\\mathbf{b}|\\cos\\theta = a_1b_1 + a_2b_2 + a_3b_3',
        },
        {
          name: 'Vector (cross) product',
          tex: '\\mathbf{a}\\times\\mathbf{b} = \\begin{vmatrix} \\mathbf{i} & \\mathbf{j} & \\mathbf{k} \\\\ a_1 & a_2 & a_3 \\\\ b_1 & b_2 & b_3 \\end{vmatrix}',
        },
        { name: 'Scalar resolute of a on b', tex: '\\mathbf{a}\\cdot\\hat{\\mathbf{b}}' },
        {
          name: 'Vector equation of a line',
          tex: '\\mathbf{r}(t) = \\mathbf{r}_1 + t\\,\\mathbf{r}_2',
        },
        {
          name: 'Vector equation of a plane',
          tex: '\\mathbf{r}\\cdot\\mathbf{n} = \\mathbf{a}\\cdot\\mathbf{n}',
          note: 'Cartesian form: ax + by + cz = d',
        },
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
        { name: 'Antiderivative of 1/x', tex: '\\int \\frac{1}{x}\\,dx = \\log_e|x| + c' },
        { name: 'Tangent', tex: '\\frac{d}{dx}(\\tan(ax)) = a\\sec^2(ax)' },
        {
          name: 'Inverse sine',
          tex: '\\frac{d}{dx}\\left(\\sin^{-1}\\tfrac{x}{a}\\right) = \\frac{1}{\\sqrt{a^2 - x^2}}',
          note: 'a > 0',
        },
        {
          name: 'Inverse cosine',
          tex: '\\frac{d}{dx}\\left(\\cos^{-1}\\tfrac{x}{a}\\right) = \\frac{-1}{\\sqrt{a^2 - x^2}}',
          note: 'a > 0',
        },
        {
          name: 'Inverse tangent',
          tex: '\\frac{d}{dx}\\left(\\tan^{-1}\\tfrac{x}{a}\\right) = \\frac{a}{a^2 + x^2}',
        },
        {
          name: 'Antiderivative: inverse sine',
          tex: '\\int \\frac{1}{\\sqrt{a^2 - x^2}}\\,dx = \\sin^{-1}\\tfrac{x}{a} + c',
        },
        {
          name: 'Antiderivative: inverse tangent',
          tex: '\\int \\frac{a}{a^2 + x^2}\\,dx = \\tan^{-1}\\tfrac{x}{a} + c',
        },
        { name: 'Product rule', tex: '\\frac{d}{dx}(uv) = u\\frac{dv}{dx} + v\\frac{du}{dx}' },
        {
          name: 'Quotient rule',
          tex: '\\frac{d}{dx}\\left(\\frac{u}{v}\\right) = \\frac{v\\frac{du}{dx} - u\\frac{dv}{dx}}{v^2}',
        },
        { name: 'Chain rule', tex: '\\frac{dy}{dx} = \\frac{dy}{du}\\cdot\\frac{du}{dx}' },
        {
          name: 'Integration by parts',
          tex: '\\int u\\frac{dv}{dx}\\,dx = uv - \\int v\\frac{du}{dx}\\,dx',
        },
        {
          name: 'Euler’s method',
          tex: 'y_{n+1} = y_n + h\\,f(x_n), \\quad x_{n+1} = x_n + h',
          note: 'For dy/dx = f(x)',
        },
        {
          name: 'Arc length',
          tex: 's = \\int_a^b \\sqrt{1 + \\left(\\frac{dy}{dx}\\right)^2}\\,dx',
        },
        { name: 'Volume of revolution about the x-axis', tex: 'V = \\int_a^b \\pi y^2\\,dx' },
        {
          name: 'Surface area of revolution',
          tex: 'S = \\int_a^b 2\\pi y\\sqrt{1 + \\left(\\frac{dy}{dx}\\right)^2}\\,dx',
        },
        {
          name: 'Acceleration',
          tex: 'a = \\frac{d^2x}{dt^2} = \\frac{dv}{dt} = v\\frac{dv}{dx} = \\frac{d}{dx}\\left(\\tfrac{1}{2}v^2\\right)',
        },
        {
          name: 'Constant acceleration',
          tex: 'v = u + at, \\quad s = ut + \\tfrac{1}{2}at^2, \\quad v^2 = u^2 + 2as, \\quad s = \\tfrac{1}{2}(u + v)t',
        },
      ],
    },
    {
      title: 'Probability and statistics',
      items: [
        { name: 'Mean of a linear function', tex: 'E(aX + b) = aE(X) + b' },
        {
          name: 'Variance of a linear function',
          tex: '\\operatorname{Var}(aX + b) = a^2\\operatorname{Var}(X)',
        },
        { name: 'Sum of random variables', tex: 'E(aX + bY) = aE(X) + bE(Y)' },
        {
          name: 'Variance of a sum (independent)',
          tex: '\\operatorname{Var}(aX + bY) = a^2\\operatorname{Var}(X) + b^2\\operatorname{Var}(Y)',
        },
        {
          name: 'Sample mean',
          tex: 'E(\\bar{X}) = \\mu, \\quad \\operatorname{sd}(\\bar{X}) = \\frac{\\sigma}{\\sqrt{n}}',
        },
        {
          name: 'Approximate 95% confidence interval for μ',
          tex: '\\left(\\bar{x} - 1.96\\frac{s}{\\sqrt{n}},\\ \\bar{x} + 1.96\\frac{s}{\\sqrt{n}}\\right)',
        },
      ],
    },
    {
      title: 'Mechanics',
      items: [
        { name: 'Momentum', tex: '\\mathbf{p} = m\\mathbf{v}' },
        { name: 'Equation of motion', tex: '\\mathbf{R} = m\\mathbf{a}' },
        { name: 'Friction', tex: 'F \\le \\mu N' },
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
