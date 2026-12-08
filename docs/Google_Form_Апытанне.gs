/**
 * Стварае гатовую Google Forms для даследчай работы «ЛідаГід».
 *
 * Як запускаць:
 * 1. Адкрыйце https://script.google.com/home і стварыце новы праект.
 * 2. Устаўце гэты код замест стандартнага.
 * 3. Выберыце функцыю createLidaGidSurvey і націсніце Run.
 * 4. Дазвольце доступ да Forms і Sheets.
 * 5. У Execution log знойдзіце спасылкі на форму, рэдагаванне і табліцу адказаў.
 *
 * Важна: запускаць адзін раз. Паўторны запуск створыць другую форму і другую табліцу.
 */
function createLidaGidSurvey() {
  const form = FormApp.create("Апытанне: ці патрэбны Лідзе лічбавы аўдыягід?");
  form.setDescription(
    "Караткая ананімная анкета для даследчай работы «ЛідаГід». 7 пытанняў, каля 2 хвілін. " +
    "Прозвішча і клас указваць не трэба."
  );
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false);
  form.setShowLinkToRespondAgain(false);
  form.setProgressBar(true);
  form.setConfirmationMessage("Дзякуй за ўдзел!");

  form.addMultipleChoiceItem()
    .setTitle("1. Хто вы?")
    .setChoiceValues(["Вучань", "Настаўнік"])
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle("2. Ці карысталіся вы калі-небудзь аўдыягідам або лічбавым пуцяўніком падчас паездкі ці экскурсіі?")
    .setChoiceValues([
      "Так, часта",
      "Так, некалькі разоў",
      "Не, але хацеў(ла) бы паспрабаваць",
      "Не, мне гэта не цікава"
    ])
    .setRequired(true);

  form.addCheckboxItem()
    .setTitle("3. Што найбольш перашкаджае карыстацца такімі гідамі?")
    .setHelpText("Можна адзначыць некалькі варыянтаў.")
    .setChoiceValues([
      "Трэба ўсталёўваць праграму",
      "Платна",
      "Мала інфармацыі пра невялікія гарады",
      "Незручна шукаць патрэбны аб'ект",
      "Няма зручнай мовы"
    ])
    .showOtherOption(true)
    .setRequired(true);

  const features = form.addCheckboxItem()
    .setTitle("4. Якія функцыі гіда для вас найбольш важныя?")
    .setHelpText("Выберыце не больш за 3 варыянты.")
    .setChoiceValues([
      "Аўдыёгід",
      "Інтэрактыўная карта",
      "Праца без інтэрнэту",
      "QR-код каля аб'екта",
      "Квізы для праверкі ведаў",
      "Некалькі моў",
      "Фота і апісанні"
    ])
    .setRequired(true);

  features.setValidation(
    FormApp.createCheckboxValidation()
      .setHelpText("Выберыце не больш за 3 варыянты.")
      .requireSelectAtMost(3)
      .build()
  );

  form.addMultipleChoiceItem()
    .setTitle("5. Ці гатовыя вы карыстацца бясплатным гідам па Лідзе, які адкрываецца ў браўзеры без усталёўкі?")
    .setChoiceValues([
      "Так",
      "Хутчэй так",
      "Хутчэй не",
      "Не",
      "Цяжка адказаць"
    ])
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle("6. Ці будзе карысны такі гід на ўроку геаграфіі ці краязнаўства або падчас школьнай экскурсіі?")
    .setChoiceValues([
      "Так",
      "Хутчэй так",
      "Хутчэй не",
      "Не",
      "Цяжка адказаць"
    ])
    .setRequired(true);

  form.addMultipleChoiceItem()
    .setTitle("7. Якая мова інтэрфейсу вам зручнейшая?")
    .setChoiceValues([
      "Беларуская",
      "Руская",
      "Англійская",
      "Не мае значэння"
    ])
    .setRequired(true);

  const sheet = SpreadsheetApp.create("Адказы: Апытанне ЛідаГід");
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  Logger.log("ФОРМА ДЛЯ РЭСПАНДЭНТАЎ: " + form.getPublishedUrl());
  Logger.log("РЭДАГАВАННЕ ФОРМЫ: " + form.getEditUrl());
  Logger.log("ТАБЛІЦА АДКАЗАЎ: " + sheet.getUrl());
}
