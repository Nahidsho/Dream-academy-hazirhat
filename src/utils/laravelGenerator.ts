export interface LaravelSourceFile {
  filename: string;
  description: string;
  code: string;
}

export function buildLaravelProjectFiles(
  schoolName = 'Dream Academy Hazirhat',
  sessionLabel = '2026–2027'
): LaravelSourceFile[] {
  const safeSchool = schoolName.replace(/'/g, "\\'");
  const safeSession = sessionLabel.replace(/'/g, "\\'");

  const readme = `# ${schoolName} — PHP Laravel 11 + MySQL ERP Package

This bundle converts your School ERP backend, MySQL database schema, fixed/percentage monthly fee discount math, JSON backup importer, and A4 printable templates (Exam Routine 4/A4, Demand Slip 4/A4, Exam Desk Slip 8/A4) into a standard PHP Laravel 11 project.

## Prerequisites
- PHP >= 8.2 (with \`pdo_mysql\`, \`mbstring\`, \`openssl\`, \`json\`, \`tokenizer\`)
- Composer & MySQL 8.0+ / MariaDB 10.6+

## Step-by-Step Setup (cPanel, VPS, or Local)

1. **Create a fresh Laravel 11 project:**
   \`\`\`bash
   composer create-project laravel/laravel school-erp
   cd school-erp
   \`\`\`

2. **Copy the exported folders from this ZIP into \`school-erp/\`:**
   - \`database/migrations/*\`
   - \`app/Models/*\`
   - \`app/Services/*\`
   - \`app/Http/Controllers/*\`
   - \`app/Console/Commands/*\`
   - \`routes/api.php\` and \`routes/web.php\`
   - \`resources/views/print/*\`

3. **Configure \`.env\` for your MySQL database:**
   \`\`\`env
   APP_NAME="${schoolName}"
   DB_CONNECTION=mysql
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_DATABASE=school_erp
   DB_USERNAME=your_mysql_user
   DB_PASSWORD=your_mysql_password
   \`\`\`

4. **Run MySQL Migrations:**
   \`\`\`bash
   php artisan migrate
   \`\`\`

5. **Import Your Live School Data from JSON Backup:**
   - In the current ERP web app, go to **Settings & Backup → Download Database Backup**.
   - Upload that JSON file to \`storage/app/school_backup.json\` on your Laravel server.
   - Run:
     \`\`\`bash
     php artisan erp:import-backup storage/app/school_backup.json
     \`\`\`

6. **Serve or Point Your Domain:**
   - Point your domain DocumentRoot (cPanel/Nginx/Apache) to \`school-erp/public\`.
   - Test A4 printable routes:
     - \`/print/exam-routine/{examId}\` (4 Class Routines per A4 Page)
     - \`/print/demand-slips\` (4 Fee Demand Slips per A4 Page)
     - \`/print/desk-slips/{examId}\` (8 Cut-Ready Exam Desk Slips per A4 Page)
`;

  const envExample = `APP_NAME="${schoolName.replace(/"/g, '')}"
APP_ENV=production
APP_KEY=
APP_DEBUG=false
APP_URL=https://yourdomain.com
ERP_VERSION=1.0
ERP_SESSION="${sessionLabel.replace(/"/g, '')}"

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=school_erp
DB_USERNAME=root
DB_PASSWORD=
`;

  const migrationPhp = `<?php

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('school_settings', function (Blueprint $table) {
            $table->id();
            $table->string('school_name')->default('${safeSchool}');
            $table->string('address')->nullable();
            $table->string('session')->default('${safeSession}');
            $table->string('phone')->nullable();
            $table->string('email')->nullable();
            $table->string('principal_name')->nullable();
            $table->string('receipt_prefix')->nullable();
            $table->string('udise_code')->nullable();
            $table->unsignedTinyInteger('pass_percentage')->default(35);
            $table->string('absent_text', 10)->default('AB');
            $table->json('extra_config')->nullable();
            $table->timestamps();
        });

        Schema::create('school_classes', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('name')->unique();
            $table->unsignedInteger('sort_order')->default(1);
            $table->string('class_teacher_id', 64)->nullable();
            $table->unsignedInteger('monthly_capacity')->default(40);
            $table->timestamps();
        });

        Schema::create('sections', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('class_name');
            $table->string('name', 20);
            $table->timestamps();
        });

        Schema::create('subjects', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('class_name')->index();
            $table->string('name');
            $table->string('code', 32)->nullable();
            $table->unsignedInteger('max_marks')->default(100);
            $table->unsignedInteger('pass_marks')->default(35);
            $table->timestamps();
        });

        Schema::create('teachers', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('staff_code')->unique();
            $table->string('name');
            $table->string('designation')->nullable();
            $table->string('qualification')->nullable();
            $table->string('subject_specialty')->nullable();
            $table->string('assigned_class')->nullable();
            $table->string('mobile', 32)->nullable();
            $table->string('email')->nullable();
            $table->date('joining_date')->nullable();
            $table->decimal('basic_salary', 10, 2)->default(0);
            $table->decimal('allowances', 10, 2)->default(0);
            $table->string('status', 20)->default('Active');
            $table->timestamps();
        });

        Schema::create('students', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('admission_no')->unique();
            $table->string('name');
            $table->string('dob', 20)->nullable();
            $table->string('gender', 16)->default('Male');
            $table->string('father_name')->nullable();
            $table->string('mother_name')->nullable();
            $table->string('mobile', 32)->nullable();
            $table->string('address')->nullable();
            $table->string('class_name')->index();
            $table->string('section', 20)->default('A');
            $table->unsignedInteger('roll_no')->default(1);
            $table->string('admission_date', 20)->nullable();
            $table->string('photo_url')->nullable();
            $table->decimal('previous_due', 10, 2)->default(0);
            $table->decimal('custom_monthly_fee', 10, 2)->nullable();
            $table->boolean('is_rte')->default(false);
            $table->string('status', 20)->default('Active');
            $table->string('parent_id', 64)->nullable();
            $table->timestamps();
        });

        Schema::create('fee_structures', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('class_name')->unique();
            $table->decimal('tuition_fee', 10, 2)->default(0);
            $table->decimal('admission_fee', 10, 2)->default(0);
            $table->decimal('exam_fee', 10, 2)->default(0);
            $table->decimal('computer_library_fee', 10, 2)->default(0);
            $table->decimal('other_charges', 10, 2)->default(0);
            $table->timestamps();
        });

        Schema::create('fee_demands', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('student_id', 64)->index();
            $table->string('admission_no');
            $table->string('student_name');
            $table->string('class_name')->index();
            $table->string('section', 20)->default('A');
            $table->string('month', 40)->index();
            $table->decimal('previous_due', 10, 2)->default(0);
            $table->decimal('current_fee', 10, 2)->default(0);
            $table->decimal('other_charges', 10, 2)->default(0);
            $table->decimal('total_demand', 10, 2)->default(0);
            $table->string('status', 20)->default('Unpaid');
            $table->timestamps();
        });

        Schema::create('fee_collections', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('receipt_no')->unique();
            $table->string('idempotency_key')->unique();
            $table->string('student_id', 64)->index();
            $table->string('admission_no');
            $table->string('student_name');
            $table->string('class_name');
            $table->string('month');
            $table->json('particulars')->nullable();
            $table->decimal('total_fee_snapshot', 10, 2)->default(0);
            $table->decimal('discount_snapshot', 10, 2)->default(0);
            $table->decimal('balance_snapshot', 10, 2)->default(0);
            $table->decimal('amount_paid', 10, 2)->default(0);
            $table->string('payment_mode', 40)->default('Cash');
            $table->date('payment_date');
            $table->string('received_by')->nullable();
            $table->text('remarks')->nullable();
            $table->timestamps();
        });

        Schema::create('discounts', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('student_id', 64)->index();
            $table->string('student_name');
            $table->string('class_name');
            $table->string('month', 40)->default('Annual');
            $table->string('concession_type');
            $table->enum('discount_mode', ['fixed', 'percentage'])->default('fixed');
            $table->decimal('discount_value', 10, 2)->default(0);
            $table->decimal('per_month_amount', 10, 2)->default(0);
            $table->decimal('amount', 10, 2)->default(0);
            $table->string('approved_by')->nullable();
            $table->string('status', 20)->default('Approved');
            $table->timestamps();
        });

        Schema::create('examinations', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('name');
            $table->string('session', 32)->default('${safeSession}');
            $table->date('start_date')->nullable();
            $table->date('end_date')->nullable();
            $table->string('status', 24)->default('Scheduled');
            $table->timestamps();
        });

        Schema::create('exam_schedules', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('exam_id', 64)->index();
            $table->string('exam_name');
            $table->date('exam_date')->index();
            $table->string('date_label', 40);
            $table->json('classes_schedule'); // {"Nursery": {"firstMeeting": "English", "secondMeeting": "---"}}
            $table->timestamps();
        });

        Schema::create('marks', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('exam_id', 64)->index();
            $table->string('student_id', 64)->index();
            $table->string('class_name');
            $table->string('subject_id', 64);
            $table->string('subject_name');
            $table->decimal('marks_obtained', 6, 2)->default(0);
            $table->decimal('max_marks', 6, 2)->default(100);
            $table->boolean('is_absent')->default(false);
            $table->timestamps();
        });

        Schema::create('results', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('exam_id', 64)->index();
            $table->string('exam_name');
            $table->string('student_id', 64)->index();
            $table->string('admission_no');
            $table->string('student_name');
            $table->string('class_name');
            $table->string('section', 20)->default('A');
            $table->decimal('total_obtained', 8, 2)->default(0);
            $table->decimal('total_max', 8, 2)->default(0);
            $table->decimal('percentage', 5, 2)->default(0);
            $table->string('grade', 10)->default('C');
            $table->unsignedInteger('position')->default(0);
            $table->string('status', 20)->default('Pass');
            $table->timestamps();
        });

        Schema::create('notices', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('title');
            $table->text('body');
            $table->string('audience', 32)->default('All');
            $table->string('priority', 24)->default('Normal');
            $table->date('notice_date')->nullable();
            $table->string('published_by')->nullable();
            $table->timestamps();
        });

        Schema::create('erp_users', function (Blueprint $table) {
            $table->string('id', 64)->primary();
            $table->string('role', 24)->index();
            $table->string('username')->unique();
            $table->string('display_name');
            $table->string('entity_id', 64)->nullable();
            $table->string('mobile', 32)->nullable();
            $table->string('password')->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        foreach ([
            'erp_users', 'notices', 'results', 'marks', 'exam_schedules', 'examinations',
            'discounts', 'fee_collections', 'fee_demands', 'fee_structures',
            'students', 'teachers', 'subjects', 'sections', 'school_classes', 'school_settings',
        ] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
`;

  const studentModelPhp = `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class Student extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id', 'admission_no', 'name', 'dob', 'gender', 'father_name', 'mother_name',
        'mobile', 'address', 'class_name', 'section', 'roll_no', 'admission_date',
        'photo_url', 'previous_due', 'custom_monthly_fee', 'is_rte', 'status', 'parent_id',
    ];

    protected $casts = [
        'roll_no' => 'integer',
        'previous_due' => 'float',
        'custom_monthly_fee' => 'float',
        'is_rte' => 'boolean',
    ];

    public function demands()
    {
        return $this->hasMany(FeeDemand::class, 'student_id');
    }

    public function collections()
    {
        return $this->hasMany(FeeCollection::class, 'student_id');
    }

    public function discounts()
    {
        return $this->hasMany(Discount::class, 'student_id');
    }
}
`;

  const otherModelsPhp = `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class SchoolSetting extends Model
{
    protected $table = 'school_settings';

    protected $fillable = [
        'school_name', 'address', 'session', 'phone', 'email',
        'principal_name', 'receipt_prefix', 'udise_code',
        'pass_percentage', 'absent_text', 'extra_config',
    ];

    protected $casts = [
        'pass_percentage' => 'integer',
        'extra_config' => 'array',
    ];
}
`;

  const feeStructureModelPhp = `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class FeeStructure extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id', 'class_name', 'tuition_fee', 'admission_fee',
        'exam_fee', 'computer_library_fee', 'other_charges',
    ];
}
`;

  const feeDemandModelPhp = `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class FeeDemand extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id', 'student_id', 'admission_no', 'student_name', 'class_name',
        'section', 'month', 'previous_due', 'current_fee', 'other_charges',
        'total_demand', 'status',
    ];
}
`;

  const feeCollectionModelPhp = `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class FeeCollection extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id', 'receipt_no', 'idempotency_key', 'student_id', 'admission_no',
        'student_name', 'class_name', 'month', 'particulars',
        'total_fee_snapshot', 'discount_snapshot', 'balance_snapshot',
        'amount_paid', 'payment_mode', 'payment_date', 'received_by', 'remarks',
    ];

    protected $casts = [
        'particulars' => 'array',
        'amount_paid' => 'float',
    ];
}
`;

  const discountModelPhp = `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class Discount extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id', 'student_id', 'student_name', 'class_name', 'month',
        'concession_type', 'discount_mode', 'discount_value',
        'per_month_amount', 'amount', 'approved_by', 'status',
    ];

    protected $casts = [
        'discount_value' => 'float',
        'per_month_amount' => 'float',
        'amount' => 'float',
    ];
}
`;

  const examScheduleModelPhp = `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class ExamSchedule extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id', 'exam_id', 'exam_name', 'exam_date', 'date_label', 'classes_schedule',
    ];

    protected $casts = [
        'classes_schedule' => 'array',
    ];
}
`;

  const examinationModelPhp = `<?php

namespace App\\Models;

use Illuminate\\Database\\Eloquent\\Model;

class Examination extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id', 'name', 'session', 'start_date', 'end_date', 'status',
    ];

    public function schedules()
    {
        return $this->hasMany(ExamSchedule::class, 'exam_id')->orderBy('exam_date');
    }
}
`;

  const discountServicePhp = `<?php

namespace App\\Services;

use App\\Models\\Discount;
use App\\Models\\FeeDemand;
use App\\Models\\Student;

class FeeDiscountService
{
    /**
     * Compute monthly discount amount (fixed Rs. or percentage %) for a single month's tuition fee.
     */
    public function calculateMonthlyDiscount(Student $student, FeeDemand $demand, iterable $approvedDiscounts): float
    {
        if ($student->is_rte) {
            return (float) $demand->current_fee;
        }

        $totalDiscount = 0.0;
        foreach ($approvedDiscounts as $dsc) {
            if ($dsc->status !== 'Approved') {
                continue;
            }
            $appliesToMonth = ($dsc->month === 'Annual' || $dsc->month === $demand->month);
            if (! $appliesToMonth) {
                continue;
            }

            if ($dsc->discount_mode === 'percentage' && $dsc->discount_value > 0) {
                $totalDiscount += round(((float) $demand->current_fee * (float) $dsc->discount_value) / 100.0, 2);
            } elseif ($dsc->per_month_amount > 0) {
                $totalDiscount += (float) $dsc->per_month_amount;
            } else {
                $totalDiscount += (float) $dsc->amount;
            }
        }

        return min((float) $demand->current_fee, $totalDiscount);
    }

    public function summarizeStudentFees(Student $student): array
    {
        $demands = $student->demands()->get();
        $discounts = $student->discounts()->where('status', 'Approved')->get();
        $paid = (float) $student->collections()->sum('amount_paid');

        $grossFees = (float) $student->previous_due;
        $totalDiscount = 0.0;

        foreach ($demands as $demand) {
            $grossFees += (float) $demand->current_fee + (float) $demand->other_charges;
            $totalDiscount += $this->calculateMonthlyDiscount($student, $demand, $discounts);
        }

        $netPayable = max(0.0, $grossFees - $totalDiscount);
        $balanceDue = max(0.0, $netPayable - $paid);

        return [
            'gross_fees' => round($grossFees, 2),
            'total_discount' => round($totalDiscount, 2),
            'net_payable' => round($netPayable, 2),
            'total_paid' => round($paid, 2),
            'balance_due' => round($balanceDue, 2),
        ];
    }
}
`;

  const apiControllerPhp = `<?php

namespace App\\Http\\Controllers\\Api;

use App\\Http\\Controllers\\Controller;
use App\\Models\\Discount;
use App\\Models\\Examination;
use App\\Models\\ExamSchedule;
use App\\Models\\FeeCollection;
use App\\Models\\FeeDemand;
use App\\Models\\FeeStructure;
use App\\Models\\SchoolSetting;
use App\\Models\\Student;
use App\\Services\\FeeDiscountService;
use Illuminate\\Http\\JsonResponse;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Str;

class ErpApiController extends Controller
{
    public function state(): JsonResponse
    {
        return response()->json([
            'Settings' => SchoolSetting::first(),
            'Students' => Student::orderBy('class_name')->orderBy('roll_no')->get(),
            'FeeStructure' => FeeStructure::all(),
            'FeeDemand' => FeeDemand::all(),
            'FeeCollection' => FeeCollection::latest('payment_date')->get(),
            'Discounts' => Discount::latest()->get(),
            'Examinations' => Examination::all(),
            'ExamSchedules' => ExamSchedule::orderBy('exam_date')->get(),
        ]);
    }

    public function exportBackup(): JsonResponse
    {
        $settings = SchoolSetting::first();
        return response()->json([
            'exportedAt' => now()->toIso8601String(),
            'school' => $settings?->school_name ?? config('app.name'),
            'schemaVersion' => '1.0',
            'database' => [
                'Settings' => $settings,
                'Students' => Student::all(),
                'FeeStructure' => FeeStructure::all(),
                'FeeDemand' => FeeDemand::all(),
                'FeeCollection' => FeeCollection::all(),
                'Discounts' => Discount::all(),
                'Examinations' => Examination::all(),
                'ExamSchedules' => ExamSchedule::all(),
            ],
        ]);
    }

    public function storeStudent(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'admission_no' => 'required|string|unique:students,admission_no',
            'name' => 'required|string|max:120',
            'class_name' => 'required|string|max:40',
            'section' => 'nullable|string|max:16',
            'roll_no' => 'nullable|integer|min:1',
            'father_name' => 'nullable|string|max:120',
            'mobile' => 'nullable|string|max:24',
            'previous_due' => 'nullable|numeric|min:0',
        ]);

        $student = Student::create(array_merge($validated, [
            'id' => 'STU-' . Str::upper(Str::random(8)),
            'section' => $validated['section'] ?? 'A',
            'roll_no' => $validated['roll_no'] ?? 1,
            'status' => 'Active',
        ]));

        return response()->json(['student' => $student], 201);
    }

    public function storeDiscount(Request $request): JsonResponse
    {
        $data = $request->validate([
            'student_id' => 'required|exists:students,id',
            'month' => 'required|string|max:40',
            'concession_type' => 'required|string|max:120',
            'discount_mode' => 'required|in:fixed,percentage',
            'discount_value' => 'required|numeric|min:0',
            'approved_by' => 'nullable|string|max:80',
        ]);

        $student = Student::findOrFail($data['student_id']);
        $feeRow = FeeStructure::where('class_name', $student->class_name)->first();
        $tuition = (float) ($student->custom_monthly_fee ?? $feeRow?->tuition_fee ?? 0);

        $perMonth = $data['discount_mode'] === 'percentage'
            ? round(($tuition * (float) $data['discount_value']) / 100.0, 2)
            : min($tuition, (float) $data['discount_value']);

        $monthsCount = $data['month'] === 'Annual' ? 12 : 1;

        $discount = Discount::create([
            'id' => 'DSC-' . Str::upper(Str::random(8)),
            'student_id' => $student->id,
            'student_name' => $student->name,
            'class_name' => $student->class_name,
            'month' => $data['month'],
            'concession_type' => $data['concession_type'],
            'discount_mode' => $data['discount_mode'],
            'discount_value' => $data['discount_value'],
            'per_month_amount' => $perMonth,
            'amount' => $perMonth * $monthsCount,
            'approved_by' => $data['approved_by'] ?? 'Administrator',
            'status' => 'Approved',
        ]);

        return response()->json(['discount' => $discount], 201);
    }

    public function collectFee(Request $request, FeeDiscountService $feeService): JsonResponse
    {
        $data = $request->validate([
            'student_id' => 'required|exists:students,id',
            'idempotency_key' => 'required|string|max:80',
            'month' => 'required|string',
            'amount_paid' => 'required|numeric|min:1',
            'payment_mode' => 'required|string|max:40',
            'payment_date' => 'required|date',
            'received_by' => 'nullable|string|max:80',
            'remarks' => 'nullable|string|max:255',
        ]);

        if ($existing = FeeCollection::where('idempotency_key', $data['idempotency_key'])->first()) {
            return response()->json(['collection' => $existing, 'duplicate' => true]);
        }

        $collection = DB::transaction(function () use ($data, $feeService) {
            $student = Student::findOrFail($data['student_id']);
            $summaryBefore = $feeService->summarizeStudentFees($student);
            $nextReceipt = (string) ((int) (FeeCollection::max(DB::raw('CAST(receipt_no AS UNSIGNED)')) ?? 1000) + 1);

            return FeeCollection::create([
                'id' => 'COL-' . Str::upper(Str::random(8)),
                'receipt_no' => $nextReceipt,
                'idempotency_key' => $data['idempotency_key'],
                'student_id' => $student->id,
                'admission_no' => $student->admission_no,
                'student_name' => $student->name,
                'class_name' => $student->class_name,
                'month' => $data['month'],
                'total_fee_snapshot' => $summaryBefore['gross_fees'],
                'discount_snapshot' => $summaryBefore['total_discount'],
                'balance_snapshot' => max(0, $summaryBefore['balance_due'] - (float) $data['amount_paid']),
                'amount_paid' => $data['amount_paid'],
                'payment_mode' => $data['payment_mode'],
                'payment_date' => $data['payment_date'],
                'received_by' => $data['received_by'] ?? 'Cashier',
                'remarks' => $data['remarks'] ?? null,
            ]);
        });

        return response()->json(['collection' => $collection], 201);
    }

    public function storeExamSchedule(Request $request): JsonResponse
    {
        $data = $request->validate([
            'exam_id' => 'required|exists:examinations,id',
            'exam_date' => 'required|date',
            'classes_schedule' => 'required|array',
        ]);

        $exam = Examination::findOrFail($data['exam_id']);
        $schedule = ExamSchedule::create([
            'id' => 'EXS-' . Str::upper(Str::random(8)),
            'exam_id' => $exam->id,
            'exam_name' => $exam->name,
            'exam_date' => $data['exam_date'],
            'date_label' => date('d M Y', strtotime($data['exam_date'])),
            'classes_schedule' => $data['classes_schedule'],
        ]);

        return response()->json(['schedule' => $schedule], 201);
    }
}
`;

  const printControllerPhp = `<?php

namespace App\\Http\\Controllers;

use App\\Models\\Examination;
use App\\Models\\ExamSchedule;
use App\\Models\\SchoolSetting;
use App\\Models\\Student;
use App\\Services\\FeeDiscountService;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\DB;

class PrintController extends Controller
{
    public function examRoutineA4(string $examId)
    {
        $settings = SchoolSetting::first();
        $exam = Examination::findOrFail($examId);
        $schedules = ExamSchedule::where('exam_id', $exam->id)->orderBy('exam_date')->get();
        $classes = DB::table('school_classes')->orderBy('sort_order')->pluck('name')->all();

        $cards = [];
        foreach ($classes as $cls) {
            $rows = [];
            foreach ($schedules as $row) {
                $entry = $row->classes_schedule[$cls] ?? ['firstMeeting' => '---', 'secondMeeting' => '---'];
                $first = trim($entry['firstMeeting'] ?? '---');
                $second = trim($entry['secondMeeting'] ?? '---');
                if ($first !== '---' || $second !== '---') {
                    $rows[] = [
                        'date_label' => $row->date_label,
                        'weekday' => date('D', strtotime($row->exam_date)),
                        'first_meeting' => $first,
                        'second_meeting' => $second,
                    ];
                }
            }
            if (! empty($rows)) {
                $cards[] = ['class_name' => $cls, 'rows' => $rows];
            }
        }

        return view('print.exam-routine-a4-4up', [
            'settings' => $settings,
            'exam' => $exam,
            'pages' => array_chunk($cards, 4),
        ]);
    }

    public function demandSlipsA4(Request $request, FeeDiscountService $feeService)
    {
        $settings = SchoolSetting::first();
        $query = Student::where('status', 'Active')->orderBy('class_name')->orderBy('roll_no');
        if ($request->filled('class_name') && $request->string('class_name') !== 'All') {
            $query->where('class_name', $request->string('class_name'));
        }

        $slips = $query->get()->map(function (Student $stu) use ($feeService) {
            return [
                'student' => $stu,
                'summary' => $feeService->summarizeStudentFees($stu),
            ];
        })->filter(fn ($row) => $row['summary']['balance_due'] > 0)->values()->all();

        return view('print.demand-slip-a4-4up', [
            'settings' => $settings,
            'slipDate' => $request->input('date', date('Y-m-d')),
            'pages' => array_chunk($slips, 4),
        ]);
    }

    public function deskSlipsA4(Request $request, string $examId)
    {
        $settings = SchoolSetting::first();
        $exam = Examination::findOrFail($examId);
        $query = Student::where('status', 'Active')->orderBy('class_name')->orderBy('roll_no');
        if ($request->filled('class_name') && $request->string('class_name') !== 'All') {
            $query->where('class_name', $request->string('class_name'));
        }

        return view('print.desk-slip-a4-8up', [
            'settings' => $settings,
            'exam' => $exam,
            'roomNo' => $request->input('room', ''),
            'pages' => array_chunk($query->get()->all(), 8),
        ]);
    }
}
`;

  const importCommandPhp = `<?php

namespace App\\Console\\Commands;

use Illuminate\\Console\\Command;
use Illuminate\\Support\\Facades\\DB;

class ImportErpBackupJson extends Command
{
    protected $signature = 'erp:import-backup {file : Path to exported JSON backup file}';
    protected $description = 'Import school ERP JSON backup exported from the web app into MySQL tables';

    public function handle(): int
    {
        $path = $this->argument('file');
        if (! is_file($path)) {
            $this->error("Backup file not found: {$path}");
            return self::FAILURE;
        }

        $payload = json_decode(file_get_contents($path), true);
        $db = $payload['database'] ?? $payload;
        if (! is_array($db) || ! isset($db['Students'])) {
            $this->error('Invalid backup JSON structure.');
            return self::FAILURE;
        }

        DB::transaction(function () use ($db) {
            if (! empty($db['Settings'])) {
                $s = $db['Settings'];
                DB::table('school_settings')->updateOrInsert(
                    ['id' => 1],
                    [
                        'school_name' => $s['schoolName'] ?? '${safeSchool}',
                        'address' => $s['address'] ?? null,
                        'session' => $s['session'] ?? '${safeSession}',
                        'phone' => $s['phone'] ?? null,
                        'email' => $s['email'] ?? null,
                        'principal_name' => $s['principalName'] ?? null,
                        'pass_percentage' => (int) ($s['passPercentage'] ?? 35),
                        'absent_text' => $s['absentText'] ?? 'AB',
                        'updated_at' => now(),
                    ]
                );
            }

            foreach ($db['Classes'] ?? [] as $cls) {
                DB::table('school_classes')->updateOrInsert(
                    ['id' => $cls['id']],
                    [
                        'name' => $cls['name'],
                        'sort_order' => (int) ($cls['order'] ?? 1),
                        'class_teacher_id' => $cls['classTeacherId'] ?? null,
                        'monthly_capacity' => (int) ($cls['monthlyCapacity'] ?? 40),
                    ]
                );
            }

            foreach ($db['Students'] ?? [] as $stu) {
                DB::table('students')->updateOrInsert(
                    ['id' => $stu['id']],
                    [
                        'admission_no' => $stu['admissionNo'],
                        'name' => $stu['name'],
                        'dob' => $stu['dob'] ?? null,
                        'gender' => $stu['gender'] ?? 'Male',
                        'father_name' => $stu['fatherName'] ?? null,
                        'mother_name' => $stu['motherName'] ?? null,
                        'mobile' => $stu['mobile'] ?? null,
                        'address' => $stu['address'] ?? null,
                        'class_name' => $stu['className'],
                        'section' => $stu['section'] ?? 'A',
                        'roll_no' => (int) ($stu['rollNo'] ?? 1),
                        'previous_due' => (float) ($stu['previousDue'] ?? 0),
                        'custom_monthly_fee' => $stu['customMonthlyFee'] ?? null,
                        'is_rte' => (bool) ($stu['isRte'] ?? false),
                        'status' => $stu['status'] ?? 'Active',
                    ]
                );
            }

            foreach ($db['FeeStructure'] ?? [] as $fs) {
                DB::table('fee_structures')->updateOrInsert(
                    ['id' => $fs['id']],
                    [
                        'class_name' => $fs['className'],
                        'tuition_fee' => (float) ($fs['tuitionFee'] ?? 0),
                        'admission_fee' => (float) ($fs['admissionFee'] ?? 0),
                        'exam_fee' => (float) ($fs['examFee'] ?? 0),
                        'computer_library_fee' => (float) ($fs['computerLibraryFee'] ?? 0),
                        'other_charges' => (float) ($fs['otherCharges'] ?? 0),
                    ]
                );
            }

            foreach ($db['Discounts'] ?? [] as $dsc) {
                DB::table('discounts')->updateOrInsert(
                    ['id' => $dsc['id']],
                    [
                        'student_id' => $dsc['studentId'],
                        'student_name' => $dsc['studentName'],
                        'class_name' => $dsc['className'],
                        'month' => $dsc['month'] ?? 'Annual',
                        'concession_type' => $dsc['concessionType'] ?? 'Fee Concession',
                        'discount_mode' => $dsc['discountMode'] ?? 'fixed',
                        'discount_value' => (float) ($dsc['discountValue'] ?? $dsc['amount'] ?? 0),
                        'per_month_amount' => (float) ($dsc['perMonthAmount'] ?? 0),
                        'amount' => (float) ($dsc['amount'] ?? 0),
                        'approved_by' => $dsc['approvedBy'] ?? 'Admin',
                        'status' => $dsc['status'] ?? 'Approved',
                    ]
                );
            }

            foreach ($db['Examinations'] ?? [] as $ex) {
                DB::table('examinations')->updateOrInsert(
                    ['id' => $ex['id']],
                    [
                        'name' => $ex['name'],
                        'session' => $ex['session'] ?? '${safeSession}',
                        'start_date' => $ex['startDate'] ?? null,
                        'end_date' => $ex['endDate'] ?? null,
                        'status' => $ex['status'] ?? 'Scheduled',
                    ]
                );
            }

            foreach ($db['ExamSchedules'] ?? [] as $sch) {
                DB::table('exam_schedules')->updateOrInsert(
                    ['id' => $sch['id']],
                    [
                        'exam_id' => $sch['examId'],
                        'exam_name' => $sch['examName'],
                        'exam_date' => $sch['date'],
                        'date_label' => $sch['dateLabel'],
                        'classes_schedule' => json_encode($sch['classes'] ?? []),
                    ]
                );
            }
        });

        $this->info('Successfully imported ERP JSON backup into MySQL!');
        return self::SUCCESS;
    }
}
`;

  const routesApiPhp = `<?php

use App\\Http\\Controllers\\Api\\ErpApiController;
use Illuminate\\Support\\Facades\\Route;

Route::get('/erp/state', [ErpApiController::class, 'state']);
Route::get('/backup/export', [ErpApiController::class, 'exportBackup']);
Route::post('/students', [ErpApiController::class, 'storeStudent']);
Route::post('/discounts', [ErpApiController::class, 'storeDiscount']);
Route::post('/fees/collect', [ErpApiController::class, 'collectFee']);
Route::post('/exam-schedules', [ErpApiController::class, 'storeExamSchedule']);
`;

  const routesWebPhp = `<?php

use App\\Http\\Controllers\\PrintController;
use Illuminate\\Support\\Facades\\Route;

Route::get('/', fn () => view('welcome'));
Route::get('/print/exam-routine/{examId}', [PrintController::class, 'examRoutineA4']);
Route::get('/print/demand-slips', [PrintController::class, 'demandSlipsA4']);
Route::get('/print/desk-slips/{examId}', [PrintController::class, 'deskSlipsA4']);
`;

  const routineBlade = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Class Exam Schedule (4 per A4) — {{ $exam->name }}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: Arial, sans-serif; margin: 0; background: #f8fafc; color: #000; }
    .sheet { width: 190mm; margin: 12px auto; background: #fff; padding: 4mm; page-break-after: always; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
    .card { border: 1.5px solid #000; min-height: 122mm; display: flex; flex-direction: column; justify-content: space-between; }
    .hdr { background: #fef3c7; border-bottom: 1px solid #000; padding: 5px 8px; }
    .hdr h2 { margin: 0; font-size: 14px; color: #991b1b; }
    .banner { background: #0f172a; color: #fff; padding: 4px 8px; font-size: 11px; font-weight: bold; display: flex; justify-content: space-between; }
    .cls-badge { background: #facc15; color: #000; padding: 1px 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th, td { border: 1px solid #000; padding: 4px 6px; text-align: center; }
    .ftr { border-top: 1px dotted #64748b; padding: 8px; font-size: 9.5px; display: flex; justify-content: space-between; }
    @media print { body { background: #fff; } .sheet { margin: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="text-align:center; padding:10px;">
    <button onclick="window.print()">Print A4 Exam Schedules (4 / Page)</button>
  </div>
  @foreach($pages as $page)
    <div class="sheet">
      <div class="grid">
        @foreach($page as $card)
          <div class="card">
            <div>
              <div class="hdr">
                <h2>{{ $settings?->school_name ?? config('app.name') }}</h2>
                <div style="font-size:9px;">Session: {{ $settings?->session ?? '${safeSession}' }}</div>
              </div>
              <div class="banner">
                <span>{{ strtoupper($exam->name) }} — EXAM SCHEDULE</span>
                <span class="cls-badge">{{ $card['class_name'] }}</span>
              </div>
              <table>
                <thead>
                  <tr><th>Date &amp; Day</th><th>1st Meeting</th><th>2nd Meeting</th></tr>
                </thead>
                <tbody>
                  @foreach($card['rows'] as $row)
                    <tr>
                      <td>{{ $row['date_label'] }} ({{ $row['weekday'] }})</td>
                      <td><strong>{{ $row['first_meeting'] }}</strong></td>
                      <td>{{ $row['second_meeting'] }}</td>
                    </tr>
                  @endforeach
                </tbody>
              </table>
            </div>
            <div class="ftr">
              <span>Admit card mandatory</span>
              <span>Principal / Exam Controller</span>
            </div>
          </div>
        @endforeach
      </div>
    </div>
  @endforeach
</body>
</html>
`;

  const deskSlipBlade = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Exam Desk Slips (8 per A4) — {{ $exam->name }}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: Arial, sans-serif; margin: 0; background: #fff; color: #000; }
    .sheet { width: 190mm; margin: 0 auto; page-break-after: always; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3.5mm; }
    .cut-box { border: 1px dashed #64748b; padding: 1.5mm; }
    .slip { border: 1.5px solid #000; min-height: 58mm; display: flex; flex-direction: column; justify-content: space-between; }
    .hdr { background: #fef3c7; border-bottom: 1px solid #000; padding: 4px 6px; font-weight: bold; color: #991b1b; font-size: 12px; }
    .bar { background: #0f172a; color: #fff; padding: 3px 6px; font-size: 9.5px; display: flex; justify-content: space-between; }
    .body { padding: 6px; font-size: 11px; }
    .roll { display: inline-block; background: #0f172a; color: #fff; padding: 2px 6px; font-weight: bold; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="text-align:center; padding:8px;">
    <button onclick="window.print()">Print Exam Desk Slips (8 / A4)</button>
  </div>
  @foreach($pages as $page)
    <div class="sheet">
      <div class="grid">
        @foreach($page as $stu)
          <div class="cut-box">
            <div class="slip">
              <div>
                <div class="hdr">{{ $settings?->school_name ?? config('app.name') }}</div>
                <div class="bar">
                  <span>DESK SLIP · {{ strtoupper($exam->name) }}</span>
                  @if($roomNo) <span>{{ $roomNo }}</span> @endif
                </div>
                <div class="body">
                  <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                    <span class="roll">ROLL: {{ $stu->roll_no }}</span>
                    <span><strong>{{ $stu->class_name }} ({{ $stu->section }})</strong></span>
                  </div>
                  <div><strong>{{ strtoupper($stu->name) }}</strong></div>
                  <div style="font-size:10px;">S/O, D/O: {{ strtoupper($stu->father_name ?? '') }}</div>
                  <div style="font-size:10px;">Student ID: {{ $stu->admission_no }}</div>
                </div>
              </div>
              <div style="border-top:1px dotted #64748b; padding:3px 6px; font-size:8.5px; display:flex; justify-content:space-between;">
                <span>EXAM HALL BENCH LABEL</span>
                <span>Invigilator</span>
              </div>
            </div>
          </div>
        @endforeach
      </div>
    </div>
  @endforeach
</body>
</html>
`;

  const demandSlipBlade = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Fee Demand Slips (4 per A4)</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: Arial, sans-serif; margin: 0; background: #fff; color: #000; }
    .sheet { width: 190mm; margin: 0 auto; page-break-after: always; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
    .slip { border: 1.5px solid #000; min-height: 122mm; display: flex; flex-direction: column; justify-content: space-between; }
    .hdr { background: #facc15; text-align: center; border-bottom: 1px solid #000; padding: 5px; font-weight: bold; color: #991b1b; font-size: 16px; }
    .sub { background: #0000cc; color: #fff; text-align: center; border-bottom: 1px solid #000; padding: 3px; font-weight: bold; font-size: 12px; }
    .meta { padding: 6px 8px; font-size: 11px; border-bottom: 1px solid #000; line-height: 1.45; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border-bottom: 1px solid #000; padding: 3px 8px; text-align: center; }
    th:first-child, td:first-child { border-right: 1px solid #000; }
    .note { background: #bfdbfe; padding: 5px 8px; font-size: 10.5px; border-bottom: 1px solid #000; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="text-align:center; padding:8px;">
    <button onclick="window.print()">Print A4 Fee Demand Slips (4 / Page)</button>
  </div>
  @foreach($pages as $page)
    <div class="sheet">
      <div class="grid">
        @foreach($page as $row)
          @php($st = $row['student'])
          @php($sum = $row['summary'])
          <div class="slip">
            <div>
              <div class="hdr">{{ $settings?->school_name ?? config('app.name') }}</div>
              <div class="sub">Fee Demand Slip</div>
              <div class="meta">
                <div><strong>SID:</strong> {{ $st->admission_no }} &nbsp;|&nbsp; <strong>Roll:</strong> {{ $st->roll_no }}</div>
                <div><strong>Name:</strong> {{ strtoupper($st->name) }}</div>
                <div><strong>Father:</strong> {{ strtoupper($st->father_name ?? '') }}</div>
                <div><strong>Class:</strong> {{ $st->class_name }} ({{ $st->section }}) &nbsp;|&nbsp; <strong>Date:</strong> {{ $slipDate }}</div>
              </div>
              <table>
                <thead><tr><th>Particulars</th><th>Amount (Rs.)</th></tr></thead>
                <tbody>
                  <tr><td>Gross Fees Due</td><td>{{ number_format($sum['gross_fees'], 0) }}</td></tr>
                  @if($sum['total_discount'] > 0)
                    <tr><td>Discount / Concession</td><td>(-) {{ number_format($sum['total_discount'], 0) }}</td></tr>
                  @endif
                  @if($sum['total_paid'] > 0)
                    <tr><td>Already Paid</td><td>(-) {{ number_format($sum['total_paid'], 0) }}</td></tr>
                  @endif
                  <tr><td><strong>Total Fee Balance Due</strong></td><td><strong>{{ number_format($sum['balance_due'], 0) }}</strong></td></tr>
                </tbody>
              </table>
              <div class="note">Kindly deposit pending fee before 15th of this month.</div>
            </div>
            <div style="padding:18px 8px 6px; font-size:10px; display:flex; justify-content:space-between; color:#475569;">
              <span>Session: {{ $settings?->session ?? '${safeSession}' }}</span>
              <span>Cashier / Principal</span>
            </div>
          </div>
        @endforeach
      </div>
    </div>
  @endforeach
</body>
</html>
`;

  return [
    {
      filename: 'README_LARAVEL_INSTALL.md',
      description: 'Step-by-step Composer, MySQL migration, and JSON backup import instructions',
      code: readme,
    },
    {
      filename: '.env.example',
      description: 'Pre-configured Laravel 11 + MySQL environment configuration',
      code: envExample,
    },
    {
      filename: 'database/migrations/2026_01_01_000001_create_school_erp_tables.php',
      description: 'MySQL schema migration for Settings, Students, Fees, Discounts & Exams',
      code: migrationPhp,
    },
    {
      filename: 'app/Models/Student.php',
      description: 'Eloquent Student model with demands, collections & discounts relations',
      code: studentModelPhp,
    },
    {
      filename: 'app/Models/SchoolSetting.php',
      description: 'Eloquent SchoolSetting model',
      code: otherModelsPhp,
    },
    {
      filename: 'app/Models/FeeStructure.php',
      description: 'Eloquent FeeStructure model',
      code: feeStructureModelPhp,
    },
    {
      filename: 'app/Models/FeeDemand.php',
      description: 'Eloquent FeeDemand model',
      code: feeDemandModelPhp,
    },
    {
      filename: 'app/Models/FeeCollection.php',
      description: 'Eloquent FeeCollection receipt model with idempotency key',
      code: feeCollectionModelPhp,
    },
    {
      filename: 'app/Models/Discount.php',
      description: 'Eloquent Discount model supporting fixed Rs. & percentage (%) concessions',
      code: discountModelPhp,
    },
    {
      filename: 'app/Models/Examination.php',
      description: 'Eloquent Examination model',
      code: examinationModelPhp,
    },
    {
      filename: 'app/Models/ExamSchedule.php',
      description: 'Eloquent ExamSchedule cross-class timetable model',
      code: examScheduleModelPhp,
    },
    {
      filename: 'app/Services/FeeDiscountService.php',
      description: 'PHP fee ledger & fixed/percentage monthly discount calculation service',
      code: discountServicePhp,
    },
    {
      filename: 'app/Http/Controllers/Api/ErpApiController.php',
      description: 'Laravel REST API controller (state, backup export, fees, discounts, exams)',
      code: apiControllerPhp,
    },
    {
      filename: 'app/Http/Controllers/PrintController.php',
      description: 'A4 PDF/Print controller for Exam Routines, Demand Slips & Desk Slips',
      code: printControllerPhp,
    },
    {
      filename: 'app/Console/Commands/ImportErpBackupJson.php',
      description: 'Artisan command (php artisan erp:import-backup) to import your JSON backup into MySQL',
      code: importCommandPhp,
    },
    {
      filename: 'routes/api.php',
      description: 'Laravel REST API routes (ERP state, backup export, fees, discounts, exams)',
      code: routesApiPhp,
    },
    {
      filename: 'routes/web.php',
      description: 'Laravel web routes for A4 printable PDF/Print templates',
      code: routesWebPhp,
    },
    {
      filename: 'resources/views/print/exam-routine-a4-4up.blade.php',
      description: 'Blade A4 4-per-page (2x2 grid) printable Class Exam Routine view',
      code: routineBlade,
    },
    {
      filename: 'resources/views/print/demand-slip-a4-4up.blade.php',
      description: 'Blade A4 4-per-page (2x2 grid) printable Fee Demand Slip view',
      code: demandSlipBlade,
    },
    {
      filename: 'resources/views/print/desk-slip-a4-8up.blade.php',
      description: 'Blade A4 8-per-page cut-ready Exam Desk Slip printable view',
      code: deskSlipBlade,
    },
  ];
}
